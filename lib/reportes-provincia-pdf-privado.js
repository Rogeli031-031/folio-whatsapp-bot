"use strict";

// Internal selector only; do not mount a public download URL. Call only after
// the connector identity has been verified, with the server's own plant scope.
const MAX_PDF_BYTES = 2 * 1024 * 1024;
const { allowed, plantScope:scopes } = require("../reportes-provincia-reader");
const PRIVATE_PDF_PATH = "/api/reportes-provincia/v1/pdf";
const HEADER_KEYS = new Set(["planta","tipo","archivo","folio"]);
const validId = x => Number.isSafeInteger(x) && x>0 && x<=2147483647;
function safeName(x) {
  return (String(x || "documento.pdf").normalize("NFC")
    .replace(/[\x00-\x1f\x7f/\\"]+/g,"_").trim().slice(0,180) || "documento.pdf");
}

async function selectPdfAttachment(client, {planta, tipo, archivo, folio}) {
  const scope = scopes(planta);
  if (!scope || !validId(archivo)) return null;
  const {ids,pid} = scope;
  if (tipo==="folio") {
    if(!validId(folio))return null;
    const q=await client.query(
      `SELECT a.file_name,a.file_size_bytes,a.s3_key
       FROM public.folio_archivos a JOIN public.folios f ON f.id=a.folio_id
       WHERE a.id=$1::int AND f.id=$2::int AND f.planta_id=ANY($3::int[])
         AND f.solo_zp_ad IS DISTINCT FROM TRUE AND upper(a.status) IN ('APROBADO','PENDIENTE','RECHAZADO')
         AND lower(a.mime_type)='application/pdf'
         AND a.file_size_bytes BETWEEN 1 AND $4::int AND a.file_name IS NOT NULL
         AND a.s3_key IS NOT NULL`,[archivo,folio,ids,MAX_PDF_BYTES]);
    return q.rows?.length===1 ? q.rows[0] : null;
  }
  if (tipo==="seh" && folio===undefined) {
    const q=await client.query(
      `SELECT file_name,file_size_bytes,s3_key,
         CASE WHEN octet_length(data) BETWEEN 1 AND $3::int THEN data END AS pdf_inline
       FROM public.seh_carpetas_legales
       WHERE id=$1::int AND planta_id=$2::int AND lower(content_type)='application/pdf'
         AND file_size_bytes BETWEEN 1 AND $3::int AND file_name IS NOT NULL`,
      [archivo,pid,MAX_PDF_BYTES]);
    return q.rows?.length===1 ? q.rows[0] : null;
  }
  return null;
}

async function readApprovedPdf(client, filter, readPrivateObject, signal) {
  const row=await selectPdfAttachment(client, filter);
  if(!row)return null;
  const storedSize=Number(row.file_size_bytes);
  if(!Number.isInteger(storedSize)||storedSize<=0||storedSize>MAX_PDF_BYTES)return null;
  let bytes=Buffer.isBuffer(row.pdf_inline) ? row.pdf_inline : null;
  if(!bytes&&typeof row.s3_key==="string"&&row.s3_key&&typeof readPrivateObject==="function") {
    // readPrivateObject must read only the application's configured bucket and
    // provide a bounded iterator; no signed URLs, redirects, or keys in output.
    const stream=await readPrivateObject(row.s3_key,{maxBytes:storedSize,signal,tipo:filter.tipo});
    let total=0; const chunks=[];
    for await(const chunk of stream){
      const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
      total+=b.length;
      if(total>storedSize||total>MAX_PDF_BYTES){
        if(typeof stream.destroy==="function")stream.destroy();
        return null;
      }
      chunks.push(b);
    }
    bytes=Buffer.concat(chunks,total);
  }
  if(!bytes||bytes.length!==storedSize||bytes.subarray(0,5).toString("ascii")!=="%PDF-")return null;
  return {name:safeName(row.file_name),mime:"application/pdf",bytes};
}

/*
 * Server-to-server only. The connector must authenticate its user and check
 * the configured subject before forwarding this request. Independently gated.
 * A caller cannot provide a bucket, object key, URL, or arbitrary filter.
 * No links, names in error messages, blob logs, or application data writes.
 */
function mountPrivatePdf(app, pool, readPrivateObject, env=process.env) {
  if (env.PROVINCIA_REPORTS_PRIVATE_PDF_ENABLED !== "1") return;
  let active=0;
  app.post(PRIVATE_PDF_PATH, async (req,res) => {
    res.set("Cache-Control","private, no-store");
    res.set("X-Content-Type-Options","nosniff");
    if (!allowed(req,env)) return res.status(401).json({error:"Sin autorización."});
    const v=req.body;
    if (!v || Object.getPrototypeOf(v)!==Object.prototype
        || Object.keys(v).some(k=>!HEADER_KEYS.has(k)) || !scopes(v.planta)
        || !validId(v.archivo) || !["folio","seh"].includes(v.tipo)
        || (v.tipo==="folio"?!validId(v.folio):Object.hasOwn(v,"folio"))) {
      return res.status(400).json({error:"Archivo o planta fuera de alcance."});
    }
    if (active>=5) return res.status(503).json({error:"Lectura temporalmente no disponible."});
    active++;
    let client,tx=false;
    try {
      client=await pool.connect();
      await client.query("BEGIN READ ONLY"); tx=true;
      await client.query("SET LOCAL statement_timeout='3000ms'");
      const out=await readApprovedPdf(client,v,readPrivateObject,AbortSignal.timeout(8000));
      await client.query("ROLLBACK"); tx=false;
      if (!out) return res.status(404).json({error:"PDF no disponible en el alcance autorizado."});
      const name = encodeURIComponent(out.name.toWellFormed ? out.name.toWellFormed() : out.name)
        .replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16));
      res.set("Content-Disposition","attachment; filename=\"documento.pdf\"; filename*=UTF-8''"+name);
      return res.status(200).type(out.mime).send(out.bytes);
    } catch {
      if (tx && client) {
        try { await client.query("ROLLBACK"); }
        catch { client.release(true); client=null; }
      }
      return res.status(503).json({error:"Lectura temporalmente no disponible."});
    } finally {
      if (client) client.release();
      active--;
    }
  });
}

module.exports={readApprovedPdf,mountPrivatePdf,MAX_PDF_BYTES};
