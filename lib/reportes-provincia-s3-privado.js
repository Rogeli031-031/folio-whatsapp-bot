"use strict";

/*
 * Uses the single existing application S3 bucket and private s3 client.
 * No arbitrary URLs, presigning, fallback, bucket listing, or writes.
 * The key must come from a scoped, exact DB row; never from user request data.
 */
const { GetObjectCommand } = require("@aws-sdk/client-s3");
const ALLOWED_PREFIXES = {
  folio:new Set(["cotizaciones","polizas","facturas"]),
  seh:new Set(["seh-carpetas-legales"]),
};
function makePrivateObjectReader(s3,bucket,ceiling=2*1024*1024) {
  if (!Number.isSafeInteger(ceiling)||ceiling<1||ceiling>80*1024*1024) return null;
  if (typeof bucket!=="string" || !bucket || typeof s3?.send!=="function") return null;
  return async (key,{maxBytes,tipo,signal}) => {
    if (!Object.hasOwn(ALLOWED_PREFIXES,tipo)||typeof key!=="string"
        || !key || Buffer.byteLength(key)>1024 || /[\\\x00-\x1f\x7f]/.test(key)
        || !Number.isSafeInteger(maxBytes) || maxBytes<1 || maxBytes>ceiling)
      throw Error("Objeto fuera de alcance.");
    const [prefix,...parts]=key.split("/");
    if(!ALLOWED_PREFIXES[tipo].has(prefix)||!parts.length
       || parts.some(p=>!p||p==="."||p===".."))throw Error("Objeto fuera de alcance.");
    const o=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:signal});
    if(o.ContentLength!==maxBytes || typeof o.Body?.[Symbol.asyncIterator]!=="function"){
      if(typeof o.Body?.destroy==="function")o.Body.destroy();
      throw Error("Tamaño de documento no coincide.");
    }
    return o.Body;
  };
}
module.exports={makePrivateObjectReader};
