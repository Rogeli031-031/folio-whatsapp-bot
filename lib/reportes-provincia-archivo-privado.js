"use strict";

const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { allowed, plantScope } = require("../reportes-provincia-reader");
const MAX_DOWNLOAD_BYTES = 80 * 1024 * 1024;
const PATH = "/api/reportes-provincia/v1/archivo";
// First rollout: exclude archives, Office bundles, and unknown binary types.
const MIME = new Set(["application/pdf", "image/png"]);
const id = value => Number.isSafeInteger(value) && value>0 && value<=2147483647;
function selector(v) {
  if(!v || Object.getPrototypeOf(v)!==Object.prototype ||
      Object.keys(v).some(k=>!["planta","tipo","folio","archivo"].includes(k)) ||
      !plantScope(v.planta) || !id(v.archivo)) return false;
  if(v.tipo==="folio") return id(v.folio);
  return v.tipo==="seh" && !Object.hasOwn(v,"folio");
}
function safeFileName(raw,mime) {
  const tidy=String(raw||"documento").normalize("NFC")
    .replace(/[\x00-\x1f\x7f\/\\\"\u202a-\u202e\u2066-\u2069]/g,"_").trim().slice(0,160);
  const plain=tidy.toWellFormed ? tidy.toWellFormed() : tidy.replace(/[\uD800-\uDFFF]/g,"_");
  const ext=mime==="application/pdf"?".pdf":".png";
  const name=plain||"documento";
  return encodeURIComponent(name.toLowerCase().endsWith(ext)?name:name+ext).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16));
}
async function findDownload(pool, v) {
  const {id: archivo, tipo}= {id:v.archivo,tipo:v.tipo};
  const {ids,pid}=plantScope(v.planta);
  const fromFolio=tipo==="folio";
  const q=fromFolio?
    { text:`SELECT a.file_name,a.file_size_bytes,a.s3_key,lower(a.mime_type) AS mime
      FROM public.folio_archivos a JOIN public.folios f ON f.id=a.folio_id
      WHERE a.id=$1::int AND f.id=$2::int AND f.planta_id=ANY($3::int[])
        AND f.solo_zp_ad IS DISTINCT FROM TRUE
        AND upper(a.status) IN ('APROBADO','PENDIENTE','RECHAZADO')
        AND a.file_size_bytes BETWEEN 1 AND $4 AND a.s3_key IS NOT NULL AND a.file_name IS NOT NULL`,
      values:[archivo,v.folio,ids,MAX_DOWNLOAD_BYTES] }:
    { text:`SELECT file_name,file_size_bytes,s3_key,lower(content_type) AS mime
      FROM public.seh_carpetas_legales
      WHERE id=$1::int AND planta_id=$2::int
        AND file_size_bytes BETWEEN 1 AND $3 AND s3_key IS NOT NULL AND file_name IS NOT NULL`,
      values:[archivo,pid,MAX_DOWNLOAD_BYTES] };
  const client=await pool.connect();
  let releaseError=false;
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout='3000ms'");
    const rows=(await client.query(q)).rows;
    if(rows.length!==1 || !MIME.has(rows[0].mime))return null;
    if(fromFolio && rows[0].mime!=="application/pdf")return null;
    return rows[0];
  } finally {
    try { await client.query("ROLLBACK"); } catch { releaseError=true; }
    client.release(releaseError);
  }
}
function bytesMatched(expected) {
  let total=0;
  return new Transform({
    transform(chunk,_,done){
      total+=chunk.length;
      return total>expected ? done(Error("Tamaño inesperado")) : done(null,chunk);
    },
    flush(done){done(total===expected?undefined:Error("Descarga incompleta"));}
  });
}
async function checkSignatureAndStream(body,mime) {
  const expected=mime==="application/pdf"?Buffer.from("%PDF-","ascii"):Buffer.from([137,80,78,71,13,10,26,10]);
  const iterator=body[Symbol.asyncIterator]();
  const first=[];
  let seen=0;
  try {
    while(seen<expected.length){
      const part=await iterator.next();
      if(part.done)throw Error("Formato incompleto");
      const chunk=Buffer.from(part.value);
      if(!chunk.length)continue;
      first.push(chunk);
      seen+=chunk.length;
    }
    const signature=Buffer.concat(first,expected.length);
    if(!signature.equals(expected))throw Error("Formato no admitido");
  }catch(e){
    if(typeof body.destroy==="function")body.destroy();
    if(typeof iterator.return==="function")await iterator.return().catch(()=>{});
    throw e;
  }
  return Readable.from((async function*(){
    try{
      yield* first;
      while(true){
        const part=await iterator.next();
        if(part.done)break;
        yield part.value;
      }
    }finally{if(typeof iterator.return==="function")await iterator.return();}
  })(),{objectMode:false});
}
function mountPrivateDownload(app,pool,readPrivateObject,env=process.env) {
  if(env.PROVINCIA_REPORTS_PRIVATE_DOWNLOAD_ENABLED!=="1" || !readPrivateObject)return;
  let active=0;
  app.post(PATH,async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    res.set("Referrer-Policy","no-referrer");
    res.set("X-Content-Type-Options","nosniff");
    if(!allowed(req,env))return res.status(401).json({error:"Sin autorización."});
    if(!selector(req.body))return res.status(400).json({error:"Archivo o planta fuera de alcance."});
    if(active>=3)return res.status(503).json({error:"Descarga temporalmente no disponible."});
    active++;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),60000);
    const stop=()=>controller.abort();
    res.once("close",stop);
    try{
      const meta=await findDownload(pool,req.body);
      if(!meta)return res.status(404).json({error:"Archivo no disponible en el alcance autorizado."});
      const size=Number(meta.file_size_bytes);
      if(!Number.isSafeInteger(size)||size<1||size>MAX_DOWNLOAD_BYTES)return res.status(404).end();
      const body=await readPrivateObject(meta.s3_key,{maxBytes:size,signal:controller.signal,tipo:req.body.tipo});
      const verifiedBody=await checkSignatureAndStream(body,meta.mime);
      res.set("Content-Length",String(size));
      res.set("Content-Disposition","attachment; filename=\"documento\"; filename*=UTF-8''"+safeFileName(meta.file_name,meta.mime));
      // The download origin never renders HTML, Office files or archives inline.
      res.status(200).type("application/octet-stream");
      await pipeline(verifiedBody,bytesMatched(size),res,{signal:controller.signal});
    }catch{
      if(!res.headersSent && !res.destroyed){
        res.removeHeader("Content-Length");
        res.removeHeader("Content-Disposition");
        return res.status(503).json({error:"Descarga temporalmente no disponible."});
      }
      if(!res.destroyed)res.destroy();
    }finally{
      clearTimeout(timer);
      res.removeListener("close",stop);
      active--;
    }
  });
}
module.exports = {MAX_DOWNLOAD_BYTES,mountPrivateDownload};
