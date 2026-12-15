import {computed,ref} from 'vue';import {auth} from './auth'
const revision=ref(0);const key=()=>`ntou-follow-local-${auth.user?.id}`;function read(){revision.value;try{return auth.user?.id?JSON.parse(localStorage.getItem(key())||'[]'):[]}catch{return []}}
export const followed=computed(read);export function toggleFollow(event){if(!auth.user?.id)return;const list=read();const next=list.some(e=>e.id===event.id)?list.filter(e=>e.id!==event.id):[...list,{id:event.id,name:event.name,registration_start:event.registration_start}];localStorage.setItem(key(),JSON.stringify(next));revision.value++}
