// A STORE-only ZIP writer. Preserve the browser's references to IndexedDB JPEG
// blobs. Only read a small slice for CRC32, never join all images in a JS buffer.
const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{
  for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
const max32=0xffffffff;
function header(size,magic){
  const bytes=new Uint8Array(size);
  const view=new DataView(bytes.buffer);
  const u16=(p,n)=>view.setUint16(p,n,true);
  const u32=(p,n)=>view.setUint32(p,n,true);
  const u64=(p,n)=>{u32(p,n);u32(p+4,Math.floor(n/0x100000000));};
  u32(0,magic);
  return {bytes,u16,u32,u64};
}
async function checksum(blob,check){
  let crc=max32;
  const chunk=256*1024;
  for(let i=0;i<blob.size;i+=chunk){
    check();
    const bytes=new Uint8Array(await blob.slice(i,i+chunk).arrayBuffer());
    for(let j=0;j<bytes.length;j++)crc=(crc>>>8)^table[(crc^bytes[j])&255];
  }
  return (crc^max32)>>>0;
}
export function lessonZip(check=()=>{}){
  const files=[],central=[],paths=new Set();
  let offset=0,dirSize=0;
  async function add(path,data){
    check();
    if(!/^[a-zA-Z0-9_./-]+$/.test(path)||path.split("/").some(p=>!p||p==="."||p==="..")||paths.has(path)||path.length>65535)
      throw Error("Некорректное или повторное имя файла в архиве.");
    const name=encoder.encode(path);
    const blob=data instanceof Blob?data:new Blob([data]);
    // Individual members are a JPEG, a text file or a drawing (never the video).
    if(blob.size>=max32)throw Error("Один из материалов урока слишком велик для упаковки.");
    const crc=await checksum(blob,check);
    const wide=offset>=max32;
    const local=header(30+name.length,0x04034b50);
    const dir=header(46+name.length+(wide?12:0),0x02014b50);
    dir.u16(4,45);
    for(const [h,p] of [[local,4],[dir,6]]){
      h.u16(p,wide?45:20);h.u16(p+2,0x800); // UTF-8, stored
      h.u16(p+8,33); // 1980-01-01
      h.u32(p+10,crc);h.u32(p+14,blob.size);h.u32(p+18,blob.size);
      h.u16(p+22,name.length);
    }
    local.bytes.set(name,30);dir.bytes.set(name,46);
    dir.u32(42,wide?max32:offset);
    if(wide){
      const extra=46+name.length;
      dir.u16(30,12);dir.u16(extra,1);dir.u16(extra+2,8);dir.u64(extra+4,offset);
    }
    files.push(local.bytes,blob);central.push(dir.bytes);paths.add(path);
    offset+=local.bytes.length+blob.size;dirSize+=dir.bytes.length;
  }
  function finish(){
    check();
    const count=paths.size,end=header(22,0x06054b50),footer=[];
    if(count>=65535||offset>=max32||dirSize>=max32){
      const z=header(56,0x06064b50),loc=header(20,0x07064b50);
      z.u64(4,44);z.u16(12,45);z.u16(14,45);z.u64(24,count);z.u64(32,count);
      z.u64(40,dirSize);z.u64(48,offset);loc.u64(8,offset+dirSize);loc.u32(16,1);
      footer.push(z.bytes,loc.bytes);
    }
    end.u16(8,Math.min(count,65535));end.u16(10,Math.min(count,65535));
    end.u32(12,Math.min(dirSize,max32));end.u32(16,Math.min(offset,max32));
    return new Blob([...files,...central,...footer,end.bytes],{type:"application/zip"});
  }
  return {add,finish};
}
