import {PhotoStore} from './card-images.js?v=9-20261127-photo-notes';
import {verifyPhotoBlob} from './jpeg.js';

export const MAX_CONVERSATION_PHOTOS=4;
const pathPattern=/^[A-Za-z0-9_-]{1,180}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;
export const isConversationPhotoPath=path=>typeof path==='string' && pathPattern.test(path);
export function validateConversationPhotoPaths(paths,conversationId) {
  if(paths==null)return [];
  if(!Array.isArray(paths) || paths.length>MAX_CONVERSATION_PHOTOS || new Set(paths).size!==paths.length ||
    paths.some(path=>!isConversationPhotoPath(path) || path.split('/')[0]!==conversationId))
    throw Error('会話の写真の保存先が正しくありません。写真は4枚まで保存できます。');
  return [...paths];
}
export function conversationPhotoPaths(conversation) {
  try {return validateConversationPhotoPaths(conversation?.photo_paths,conversation?.conversation_id);} catch {return [];}
}

export class ConversationPhotoStore extends PhotoStore {
  bucket(){return this.client.storage.from('conversation-photos');}
  async ensure(path,blob) {
    if(!isConversationPhotoPath(path))throw Error('会話の写真の保存先が正しくありません。');
    if(!(blob instanceof Blob) || blob.type!=='image/jpeg' || !blob.size || blob.size>1048576)
      throw Error('保存できる写真は1MB以下のJPEGです。');
    const bytes=await verifyPhotoBlob(blob);
    let failure;
    try {
      const result=await this.bucket().upload(path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:'3600'});
      if(!result.error)return path;
      failure=result.error;
    } catch(error){failure=error;}
    // A failed response may already have committed. Never overwrite a stable path.
    let stored;
    try {stored=new Uint8Array(await (await this.download(path)).arrayBuffer());} catch {throw failure;}
    if(stored.length!==bytes.length || bytes.some((value,index)=>stored[index]!==value))
      throw Error('保存先の写真が一致しません。写真を選び直してください。');
    return path;
  }
  async removeIfUnused(path) {
    if(!isConversationPhotoPath(path))throw Error('会話の写真の保存先が正しくありません。');
    const conversationId = path.split('/')[0];
    const {data,error}=await this.client.from('conversations').select('photo_paths')
      .eq('conversation_id', conversationId).maybeSingle();
    if (error) throw error;
    if (data === undefined) throw Error('会話の写真の使用状況を確認できませんでした。');
    if (validateConversationPhotoPaths(data?.photo_paths, conversationId).includes(path)) return false;
    // The Storage DELETE policy repeats the reference check at deletion time.
    await this.remove(path);return true;
  }
}

export async function collectConversationPhotoMedia(conversations,download,onProgress=()=>{}) {
  const media=[];const seen=new Set();
  for(const conversation of conversations) {
    const paths=validateConversationPhotoPaths(conversation.photo_paths,conversation.conversation_id);
    for(const path of paths) {
      if(seen.has(path))continue;
      onProgress(conversation);
      try {
        const blob=await download(path);
        if(!(blob instanceof Blob) || blob.type!=='image/jpeg')throw Error('JPEGを取得できませんでした。');
        const bytes=await verifyPhotoBlob(blob);
        let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        media.push({path,mime:'image/jpeg',base64:btoa(binary)});seen.add(path);
      } catch(error){throw Error(`会話の写真を取得できませんでした。再試行してください。${error.message||''}`);}
    }
  }
  return media;
}
