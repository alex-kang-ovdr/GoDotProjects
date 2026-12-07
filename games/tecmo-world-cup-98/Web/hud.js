export function createHUD(ctx) {
 const W=704,H=448;let now=0;
  function polygon(points, fill, stroke, width = 1) {
    if (!points.length) return;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath(); if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  function text(str, x, y, size, fill='#ffffff', options={}) {
    ctx.save();ctx.font=`${options.italic?'italic ':''}${options.weight||900} ${size}px ${options.font||'Arial Black, Arial, sans-serif'}`;
    ctx.textAlign=options.align||'center';ctx.textBaseline='top';ctx.lineJoin='round';
    if(options.shadow!==false){ctx.fillStyle=options.shadowColor||'rgba(0,0,0,.72)';ctx.fillText(str,x+2,y+3);}
    if(options.stroke){ctx.strokeStyle=options.stroke;ctx.lineWidth=options.strokeWidth||3;ctx.strokeText(str,x,y);}
    ctx.fillStyle=fill;ctx.fillText(str,x,y);ctx.restore();
  }

  function flag(id,x,y,w,h) {
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
    const horizontal=(colors)=>colors.forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(x,y+h*i/colors.length,w,h/colors.length+1);});
    const vertical=(colors)=>colors.forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(x+w*i/colors.length,y,w/colors.length+1,h);});
    if(id==='brazil'){
      ctx.fillStyle='#159341';ctx.fillRect(x,y,w,h);polygon([{x:x+w*.5,y:y+3},{x:x+w-6,y:y+h*.5},{x:x+w*.5,y:y+h-3},{x:x+6,y:y+h*.5}],'#e9cb32');ctx.fillStyle='#193a82';ctx.beginPath();ctx.ellipse(x+w*.5,y+h*.5,w*.14,h*.34,0,0,7);ctx.fill();
    }else if(id==='korea'||id==='japan'){
      ctx.fillStyle='#f2f0e6';ctx.fillRect(x,y,w,h);ctx.fillStyle=id==='korea'?'#bb2733':'#c72236';ctx.beginPath();ctx.arc(x+w*.5,y+h*.5,h*.3,0,7);ctx.fill();
      if(id==='korea'){ctx.fillStyle='#235499';ctx.beginPath();ctx.arc(x+w*.5,y+h*.5,h*.3,0,Math.PI);ctx.fill();ctx.strokeStyle='#17262c';ctx.lineWidth=2;for(const sx of [-1,1])for(const sy of [-1,1])for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(x+w*.5+sx*w*.29+i*2,y+h*.5+sy*h*.25-3);ctx.lineTo(x+w*.5+sx*w*.29+i*2+5,y+h*.5+sy*h*.25+3);ctx.stroke();}}
    }else if(id==='germany')horizontal(['#252623','#b92b33','#e3be40']);
    else if(id==='france')vertical(['#254e96','#ececde','#bd2b36']);
    else if(id==='italy')vertical(['#329458','#e6e7d9','#bf3039']);
    else if(id==='argentina')horizontal(['#81bada','#f3f0e5','#81bada']);
    else if(id==='colombia')horizontal(['#edc83c','#edc83c','#24519e','#c3303d']);
    else if(id==='yugoslavia'){
      horizontal(['#244a91','#efede1','#c0313d']);
      const star=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=(i%2?.4:1)*h*.38;star.push({x:x+w*.5+Math.cos(a)*r,y:y+h*.5+Math.sin(a)*r});}polygon(star,'#c82a36','#edc85d',1);
    }
    else if(id==='netherlands')horizontal(['#c53a43','#eeece4','#294d94']);
    else if(id==='spain')horizontal(['#be2f39','#e9c53f','#e9c53f','#be2f39']);
    else if(id==='nigeria')vertical(['#21905d','#f1efdf','#21905d']);
    else if(id==='england'){
      ctx.fillStyle='#f2f0e6';ctx.fillRect(x,y,w,h);ctx.fillStyle='#bf2c37';ctx.fillRect(x+w*.43,y,w*.14,h);ctx.fillRect(x,y+h*.39,w,h*.22);
    }else if(id==='usa'){
      horizontal(Array.from({length:9},(_,i)=>i%2?'#f0ebe0':'#b93643'));ctx.fillStyle='#223f7d';ctx.fillRect(x,y,w*.4,h*.56);ctx.fillStyle='#e5e8e4';for(let j=0;j<3;j++)for(let i=0;i<5;i++)ctx.fillRect(x+3+i*w*.065,y+2+j*h*.14,1.5,1.5);
    }else if(id==='cameroon')vertical(['#187e57','#be2e3b','#e7c333']);
    else if(id==='mexico')vertical(['#247b58','#e9e6d9','#c6363f']);
    else if(id==='croatia')horizontal(['#cc3a40','#e8e8df','#33559a']);
    else if(id==='russia')horizontal(['#f1eee5','#3763b0','#bc343f']);
    else horizontal(['#3a689a','#f0eee5','#ba3942']);
    ctx.restore();
  }

  function hud(game) {
    const y=13;
    function teamPanel(team,score,side){
      const x=side?439:15,w=250;
      const metal=ctx.createLinearGradient(0,y,0,y+51);metal.addColorStop(0,'rgba(10,37,56,.86)');metal.addColorStop(.3,'rgba(162,180,183,.45)');metal.addColorStop(.51,'rgba(20,46,50,.5)');metal.addColorStop(1,'rgba(3,33,40,.86)');
      ctx.fillStyle=metal;ctx.fillRect(x,y,w,51);ctx.strokeStyle='rgba(193,217,204,.65)';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,w-1,50);
      const fx=side?x+105:x+4;flag(team.id,fx,y+4,139,39);
      ctx.fillStyle='rgba(18,28,31,.22)';ctx.fillRect(fx,y+4,139,39);
      for(let ly=y+5;ly<y+44;ly+=4){ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(fx,ly,139,1);}
      const tx=fx+69;
      text(team.short||'TEAM',tx,y-1,37,'#fffce9',{stroke:'rgba(19,28,27,.75)',strokeWidth:4});
      const sx=side?x+28:x+216;
      const fill=ctx.createLinearGradient(0,y,0,y+50);fill.addColorStop(0,'#ffffff');fill.addColorStop(.5,'#e5e8e4');fill.addColorStop(1,'#aeb8b1');
      text(String(score),sx,y-6,61,fill,{stroke:'#5c716b',strokeWidth:1.5});
    }
    teamPanel(game.teams[0]||{},game.score?.[0]||0,0);teamPanel(game.teams[1]||{},game.score?.[1]||0,1);
    ctx.fillStyle='rgba(24,39,30,.45)';ctx.fillRect(298,13,108,53);
    text('TIME',352,9,25,'#fffbe8',{shadowColor:'#6b4b27'});
    text(String(Math.max(0,Math.ceil(game.clock||0))).padStart(2,'0'),352,31,40,'#f36a3c',{stroke:'#fffbd8',strokeWidth:2,shadowColor:'#6b3825'});
    text('CREDIT 0',688,400,22,'#fffde9',{align:'right',shadowColor:'rgba(56,67,22,.65)'});
  }

  function overlays(game,view) {
    if(game.phase==='ready'){
      if(Math.floor(now*1.7)%2===0)text('PRESS START',352,316,30,'#fffbea',{stroke:'#263c1b',strokeWidth:4});
      text('1 PLAYER',352,354,13,'#fffbea',{stroke:'#344d24',strokeWidth:2});
    }else if(game.phase==='goal'){
      const goalFill=ctx.createLinearGradient(0,170,0,248);goalFill.addColorStop(0,'#fffbc5');goalFill.addColorStop(.45,'#ffe943');goalFill.addColorStop(1,'#f3a420');
      text('GOAL!',352,168,76,goalFill,{italic:true,stroke:'#ad231c',strokeWidth:7,shadowColor:'#244522'});
      text(`${game.score[0]}  —  ${game.score[1]}`,352,251,31,'#ffffff',{stroke:'#204025',strokeWidth:4});
    }else if(game.phase==='kickoff'){
      text('KICK OFF',352,188,41,'#fff7bf',{italic:true,stroke:'#20462f',strokeWidth:5});
    }else if(game.phase==='restart'){
      const msg=game.message||'PLAY ON';text(msg.toUpperCase(),352,200,26,'#fff9bb',{stroke:'#20452d',strokeWidth:4});
    }else if(game.phase==='halftime'){
      text('HALF TIME',352,186,45,'#fff0a1',{stroke:'#28442a',strokeWidth:5});
    }else if(game.phase==='finished'){
      text('TIME UP',352,172,53,'#fff4bc',{stroke:'#253e29',strokeWidth:5});
      const a=game.score[0],b=game.score[1];text(a===b?'DRAW GAME':a>b?'YOU WIN!':'GAME OVER',352,236,33,a>=b?'#fff6a5':'#f8e8d6',{stroke:'#28452a',strokeWidth:4});
    }
    if(view.paused&&game.phase!=='ready'){
      ctx.fillStyle='rgba(8,18,17,.22)';ctx.fillRect(0,77,W,302);text('PAUSE',352,208,35,'#fff6ce',{stroke:'#273c30',strokeWidth:4});
    }
    if(view.scanlines){ctx.fillStyle='rgba(7,13,15,.15)';for(let y=0;y<H;y+=3)ctx.fillRect(0,y,W,1);}
  }


 return {text, flag, render(game,view,time){now=time;hud(game);overlays(game,view);}};
}

