import {nativeArt,NATIVE_PALETTE} from './native-art.js';
import {CHARACTER_PORTRAITS} from './character-portraits.js';

/** Stable visual identities for the current captured team lineup. Native HUD
 * order is not the game's seven-player roster-menu order. Unidentified away
 * reserves are explicitly generic; no fictional names are presented as canon.
 * Canvas data is decoded lazily so engine imports also work in pure Node. */
const home=[
 ['danpei','통키','いちげき だんぺい',3,'danpei','tongki','captured'],
 ['kazami','카자미','かざみ まさる',0,'kazami','greenStep','captured'],
 ['hayami','하야미','はやみ まなぶ',1,'hayami','greenRun','captured'],
 ['hiura','히우라','ひうら たかし',2,'hiura','greenIdle','captured'],
 ['chinnen','맹태','こぼとけ ちんねん',null,'chinnen',null,'portrait-reconstructed'],
 ['mikasa','미카사','みかさ キャプテン',null,'mikasa',null,'portrait-reconstructed'],
 ['hishikata','히시카타','ひしかた まさる',null,'hishikata',null,'portrait-reconstructed']
];
const away=[
 ['taiga','태백','二階堂大河',4,'taiga',null,'captured'],
 ['arrows-2','성 아로즈 2',null,5,'arrows-short',null,'captured-unidentified'],
 ['arrows-3','성 아로즈 3',null,6,'arrows-fringe',null,'captured-unidentified'],
 ['arrows-4','성 아로즈 4',null,7,'arrows-crew','yellowRun','captured-unidentified'],
 ['arrows-5','성 아로즈 5',null,7,'arrows-crew',null,'generic-reserve'],
 ['arrows-6','성 아로즈 6',null,6,'arrows-fringe',null,'generic-reserve'],
 ['arrows-7','성 아로즈 7',null,5,'arrows-short',null,'generic-reserve']
];
const profile=(row,team,kind)=>Object.freeze({id:row[0],name:row[1],label:row[1],sourceName:row[2],portraitIndex:row[3],portraitKey:row[3]===null?row[0]:'native:'+row[3],headKey:row[4],nativeIdleKey:row[5],provenance:row[6],team,kind,sourceRosterIndex:team===0?[1,4,5,3,2,6,7][kind]:null,hudOrder:team===0?((kind+3)%4):kind});
export const CHARACTER_PROFILES=Object.freeze([Object.freeze(home.map((row,kind)=>profile(row,0,kind))),Object.freeze(away.map((row,kind)=>profile(row,1,kind)))]);
export function characterProfile(team=0,kind=0){return CHARACTER_PROFILES[team===1?1:0][Number.isInteger(kind)&&kind>=0&&kind<7?kind:0];}

const cache=new Map(),alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export function characterPortrait(team,kind){
 const p=characterProfile(team,kind);if(p.portraitIndex!==null)return nativeArt('portrait'+p.portraitIndex);
 if(cache.has(p.id))return cache.get(p.id);
 const source=CHARACTER_PORTRAITS[p.portraitKey];if(!source)return nativeArt('portrait'+(p.team?7:2));
 const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(source.w,source.h):document.createElement('canvas');canvas.width=source.w;canvas.height=source.h;
 const ctx=canvas.getContext('2d'),image=ctx.createImageData(source.w,source.h);
 source.rows.forEach((row,y)=>[...row].forEach((value,x)=>{const color=NATIVE_PALETTE[alphabet.indexOf(value)];if(!color||color==='transparent')return;const index=(y*source.w+x)*4;image.data[index]=parseInt(color.slice(1,3),16);image.data[index+1]=parseInt(color.slice(3,5),16);image.data[index+2]=parseInt(color.slice(5,7),16);image.data[index+3]=255;}));ctx.putImageData(image,0,0);cache.set(p.id,canvas);return canvas;
}
export function drawCharacterPortrait(ctx,team,kind,x,y){const image=characterPortrait(team,kind);if(image)ctx.drawImage(image,Math.round(x),Math.round(y));}
