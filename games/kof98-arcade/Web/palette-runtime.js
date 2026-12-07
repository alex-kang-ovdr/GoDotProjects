// MUGEN PalFX order: color saturation, inversion, then (channel + add) * mul.
// Target effects use their own source tick clock; original atlas pixels remain intact.
export function samplePalFx(profile,age=0){
  if(!profile||age<0||age>=profile.life)return null;
  const color=Math.max(0,Math.min(256,profile.color??256))/256;
  const sin=profile.sinadd||[0,0,0,1],period=Math.max(1,sin[3]||1);
  const add=[0,1,2].map(c=>(profile.add?.[c]||0)+Math.trunc((sin[c]||0)*Math.sin(2*Math.PI*age/period)));
  const mul=profile.mul||[256,256,256],invert=!!profile.invertall;
  return {color,invert,add,mul,key:`${color}:${+invert}:${add.join(',')}:${mul.join(',')}`};
}

export function transformPalFxPixels(pixels,sample){
  if(!sample)return pixels;
  for(let p=0;p<pixels.length;p+=4){
    if(!pixels[p+3])continue;
    const gray=(pixels[p]+pixels[p+1]+pixels[p+2])/3;
    for(let c=0;c<3;c++){
      let value=gray*(1-sample.color)+pixels[p+c]*sample.color;
      if(sample.invert)value=255-value;
      pixels[p+c]=Math.max(0,Math.min(255,(value+sample.add[c])*sample.mul[c]/256));
    }
  }
  return pixels;
}
