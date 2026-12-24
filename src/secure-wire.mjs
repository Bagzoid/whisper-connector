// Compact JWS (ES256) and JWE (RSA-OAEP-256 or dir + A256GCM).
// Only these exact protected headers are accepted. No remote key resolution.
function secureWire() {
  const subtle=crypto.subtle, utf8=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
  const ec={name:'ECDSA',namedCurve:'P-256'}, signing={name:'ECDSA',hash:'SHA-256'};
  const rsa={name:'RSA-OAEP',hash:'SHA-256'};
  function check(ok) { if(!ok) throw Error('Invalid secure message'); }
  function encode(data) {
    const bytes=new Uint8Array(data);
    let s='';
    for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  function decode(s) {
    check(typeof s==='string' && /^[a-zA-Z0-9_-]+$/.test(s));
    const data=Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    check(encode(data)===s);
    return data;
  }
  const pack=x=>encode(utf8.encode(JSON.stringify(x)));
  const unpack=s=>JSON.parse(decoder.decode(decode(s)));
  const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
  const hash=async s=>encode(await subtle.digest('SHA-256',utf8.encode(s)));
  const pub=async k=>encode(await subtle.exportKey('spki',k));
  const secret=async k=>encode(await subtle.exportKey('pkcs8',k));
  const verifier=s=>subtle.importKey('spki',decode(s),ec,false,['verify']);
  const signer=s=>subtle.importKey('pkcs8',decode(s),ec,false,['sign']);
  const recipient=s=>subtle.importKey('spki',decode(s),rsa,false,['encrypt']);
  const privateRSA=s=>subtle.importKey('pkcs8',decode(s),rsa,false,['decrypt']);
  async function identity(exportable=false) {
    const keys=await subtle.generateKey(ec,exportable,['sign','verify']);
    return {pub:await pub(keys.publicKey),key:exportable?await secret(keys.privateKey):keys.privateKey};
  }
  async function machine() {
    const pair=await subtle.generateKey({...rsa,modulusLength:3072,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
    return {sign:await identity(true),box:await pub(pair.publicKey),decrypt:await secret(pair.privateKey)};
  }
  const header=type=>pack({alg:'ES256',typ:'whisper-'+type+'-v1'});
  async function sign(type,data,key) {
    const message=header(type)+'.'+pack(data);
    return message+'.'+encode(await subtle.sign(signing,key,utf8.encode(message)));
  }
  async function verify(type,packet,publicKey) {
    const parts=packet.split('.');
    check(parts.length===3 && parts[0]===header(type));
    check(await subtle.verify(signing,await verifier(publicKey),decode(parts[2]),utf8.encode(parts[0]+'.'+parts[1])));
    return unpack(parts[1]);
  }
  const protectedHeader=(type,direct)=>pack({alg:direct?'dir':'RSA-OAEP-256',enc:'A256GCM',typ:'whisper-'+type+'-v1'});
  const aes=(raw,action)=>subtle.importKey('raw',raw,'AES-GCM',false,[action]);
  async function seal(type,value,key,direct) {
    const h=protectedHeader(type,direct), iv=crypto.getRandomValues(new Uint8Array(12));
    const raw=decode(direct?key:random());
    const wrapped=direct?'':encode(await subtle.encrypt({name:'RSA-OAEP'},await recipient(key),raw));
    const ciphertext=new Uint8Array(await subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(h)},
      await aes(raw,'encrypt'),utf8.encode(JSON.stringify(value))));
    return [h,wrapped,encode(iv),encode(ciphertext.slice(0,-16)),encode(ciphertext.slice(-16))].join('.');
  }
  async function open(type,packet,key,direct) {
    const parts=packet.split('.');
    const [h,wrapped,nonce,cipher,tag]=parts;
    check(parts.length===5 && h===protectedHeader(type,direct) && (wrapped==='')===direct);
    const raw=direct?decode(key):new Uint8Array(await subtle.decrypt({name:'RSA-OAEP'},await privateRSA(key),decode(wrapped)));
    const iv=decode(nonce),mac=decode(tag),payload=decode(cipher);
    check(raw.length===32 && iv.length===12 && mac.length===16);
    const combined=new Uint8Array(payload.length+16);
    combined.set(payload);combined.set(mac,payload.length);
    return JSON.parse(decoder.decode(await subtle.decrypt({name:'AES-GCM',iv,additionalData:utf8.encode(h)},
      await aes(raw,'decrypt'),combined)));
  }
  const fingerprint=async descriptor=>(await hash(pack(descriptor))).slice(0,20).match(/.{4}/g).join(' ');
  async function question(meta,text,identity,peer,epoch) {
    const payload={text,reply:random()};
    return sign('command',{...meta,sender:identity.pub,
      box:await seal('prompt',payload,peer.box,false),
      history:await seal('history',payload,epoch,true)},identity.key);
  }
  async function answer(packet,reply,body,secretKey) {
    return sign('result',{request:await hash(packet),box:await seal('answer',body,reply,true)},await signer(secretKey));
  }
  async function readAnswer(packet,result,peer,reply) {
    const value=await verify('result',result,peer.verify);
    check(value.request===await hash(packet));
    return open('answer',value.box,reply,true);
  }
  return {encode,decode,pack,unpack,hash,check,random,identity,machine,sign,verify,verifier,recipient,
    seal,open,question,answer,readAnswer,fingerprint};
}

export const wire=secureWire();
