import { albumPath, albumPhoto, maxPhotoBytes, type AlbumPhoto } from "@/domain/avatar/album";
import { getSupabaseClient } from "@/lib/supabase/client";

const storage = () => getSupabaseClient()!.storage.from("growth-album");
const pageSize = 6;

export async function rasterize(url: string) {
  if (!url.startsWith("data:image/")) throw new Error("INVALID_IMAGE");
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  const factor = Math.min(1, 768 / Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("NO_CANVAS");
  context.drawImage(image,0,0,canvas.width,canvas.height);
  const raster = canvas.toDataURL("image/webp",0.9);
  return raster.startsWith("data:image/webp") ? raster : canvas.toDataURL("image/png");
}

async function readPhoto(owner: string, id: string) {
  const {data,error} = await storage().download(albumPath(owner,id));
  if (error || !data || data.size > maxPhotoBytes) throw new Error("READ_FAILED");
  const photo = albumPhoto.parse(JSON.parse(await data.text()));
  if (photo.id !== id) throw new Error("INVALID_ID");
  return photo;
}

export async function savePhoto(owner: string, photo: AlbumPhoto) {
  const path = albumPath(owner,photo.id);
  const json = JSON.stringify(albumPhoto.parse(photo));
  const file = new Blob([json],{type:"application/json"});
  if (file.size > maxPhotoBytes) throw new Error("TOO_LARGE");
  const {error} = await storage().upload(path,file,{contentType:"application/json",upsert:false,cacheControl:"0"});
  // The first request may have committed before its response was lost.
  if (error && JSON.stringify(await readPhoto(owner,photo.id)) !== json) throw error;
}

export async function loadPhotos(owner: string, page: number) {
  const {data,error} = await storage().list(owner,{
    limit:pageSize+1, offset:page*pageSize, sortBy:{column:"created_at",order:"desc"},
  });
  if (error || !data) throw new Error("LIST_FAILED");
  const photos = await Promise.all(data.slice(0,pageSize).map(async file => {
    const id = file.name.replace(/[.]json$/,"");
    try { return { id, photo:await readPhoto(owner,id) }; }
    catch { return { id, photo:null }; }
  }));
  return { photos, more:data.length > pageSize };
}

export async function removePhoto(owner: string,id: string) {
  const path = albumPath(owner,id);
  const {data,error} = await storage().remove([path]);
  if (error || !data?.length) throw new Error("DELETE_FAILED");
}
