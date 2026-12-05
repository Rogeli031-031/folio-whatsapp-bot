"use strict";

// Internal selector only; do not mount a public download URL. Call only after
// the connector identity has been verified, with the server's own plant scope.
const MAX_PDF_BYTES = 2 * 1024 * 1024;
const BASE = Object.freeze({ACAPULCO:[1,11,12], PUEBLA:[2,14], TEHUACAN:[3,15],
  QUERETARO:[4,16], SANLUIS:[5,18], MORELOS:[6,13]});
const validId = x => Number.isSafeInteger(x) && x>0 && x<=2147483647;
function safeName(x) {
  return (String(x || "documento.pdf").normalize("NFC")
    .replace(/[\x00-\x1f\x7f/\\"]+/g,"_").trim().slice(0,180) || "documento.pdf");
}

async function selectPdfAttachment(client, {planta, tipo, archivo, folio}) {
  if (!Object.hasOwn(BASE,planta) || !validId(archivo)) return null;
  const ids=BASE[planta];
  if (tipo==="folio") {
    if(!validId(folio))return null;
    const q=await client.query(
      `SELECT a.file_name,a.file_size_bytes,a.s3_key
       FROM public.folio_archivos a JOIN public.folios f ON f.id=a.folio_id
       WHERE a.id=$1::int AND f.id=$2::int AND f.planta_id=ANY($3::int[])
         AND f.solo_zp_ad IS DISTINCT FROM TRUE AND lower(a.mime_type)='application/pdf'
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
      [archivo,ids[0],MAX_PDF_BYTES]);
    return q.rows?.length===1 ? q.rows[0] : null;
  }
  return null;
}

async function readApprovedPdf(client, filter, readPrivateObject) {
  const row=await selectPdfAttachment(client, filter);
  if(!row)return null;
  const storedSize=Number(row.file_size_bytes);
  if(!Number.isInteger(storedSize)||storedSize<=0||storedSize>MAX_PDF_BYTES)return null;
  let bytes=Buffer.isBuffer(row.pdf_inline) ? row.pdf_inline : null;
  if(!bytes&&typeof row.s3_key==="string"&&row.s3_key&&typeof readPrivateObject==="function") {
    // readPrivateObject must read only the application's configured bucket and
    // provide a bounded iterator; no signed URLs, redirects, or keys in output.
    const stream=await readPrivateObject(row.s3_key,{maxBytes:storedSize});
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

module.exports={readApprovedPdf,MAX_PDF_BYTES};
