sap.ui.define([], function () {
  "use strict";
  return async function editImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('画像を開けません。')); image.src = url; });
      return await new Promise((resolve, reject) => {
        const overlay = document.createElement('div');
        overlay.className = 'photoEditorOverlay';
        overlay.innerHTML = '<div class="photoEditor" role="dialog" aria-modal="true" aria-label="写真の編集"><div class="photoEditorCanvas"><canvas></canvas></div><div class="photoEditorActions"><button type="button" data-action="pen" aria-pressed="false" aria-label="ペン" title="ペン">✏</button><button type="button" data-action="crop" aria-pressed="true" aria-label="切り抜き" title="切り抜き">✂</button><input type="color" value="#ff0000" aria-label="ペンの色"><button type="button" data-action="rotate">右転</button><button type="button" data-action="undo">復元</button><button type="button" data-action="reset">選択X</button><button type="button" data-action="cancel">取消</button><button type="button" data-action="apply">決定</button></div></div>';
        document.body.appendChild(overlay);
        const canvas = overlay.querySelector('canvas'), ctx = canvas.getContext('2d');
        let angle = 0, selected = null, start = null, mode = 'crop', activeStroke = null;
        const strokes = [], color = overlay.querySelector('input[type="color"]');
        const close = value => { overlay.remove(); resolve(value); };
        function drawStrokes(context) {
          for (const stroke of strokes) {
            if (!stroke.points.length) continue;
            context.beginPath();context.lineCap='round';context.lineJoin='round';context.strokeStyle=stroke.color;context.fillStyle=stroke.color;context.lineWidth=stroke.width;
            context.moveTo(stroke.points[0].x,stroke.points[0].y);
            if(stroke.points.length===1){context.arc(stroke.points[0].x,stroke.points[0].y,stroke.width/2,0,Math.PI*2);context.fill();}
            else {for(const p of stroke.points.slice(1))context.lineTo(p.x,p.y);context.stroke();}
          }
        }
        function draw() {
          const sideways = angle % 180 !== 0;
          const width = sideways ? image.naturalHeight : image.naturalWidth, height = sideways ? image.naturalWidth : image.naturalHeight;
          const scale = Math.min(1, 1200 / Math.max(width, height));
          canvas.width = Math.max(1, Math.round(width * scale));canvas.height = Math.max(1, Math.round(height * scale));
          ctx.save();ctx.translate(canvas.width / 2, canvas.height / 2);ctx.rotate(angle * Math.PI / 180);ctx.scale(scale,scale);ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);drawStrokes(ctx);ctx.restore();
          if (selected) {ctx.strokeStyle='#ff3333';ctx.lineWidth=4;ctx.strokeRect(selected.x,selected.y,selected.w,selected.h);}
        }
        const point = event => {const rect=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(canvas.width,(event.clientX-rect.left)*canvas.width/rect.width)),y:Math.max(0,Math.min(canvas.height,(event.clientY-rect.top)*canvas.height/rect.height))};};
        const imagePoint = p => {const scale=canvas.width/(angle%180!==0?image.naturalHeight:image.naturalWidth),x=(p.x-canvas.width/2)/scale,y=(p.y-canvas.height/2)/scale,rad=-angle*Math.PI/180;return {x:x*Math.cos(rad)-y*Math.sin(rad),y:x*Math.sin(rad)+y*Math.cos(rad)};};
        canvas.addEventListener('pointerdown', event => {event.preventDefault();start=point(event);canvas.setPointerCapture(event.pointerId);if(mode==='pen'){activeStroke={color:color.value,width:Math.max(2,Math.min(image.naturalWidth,image.naturalHeight)*0.006),points:[imagePoint(start)]};strokes.push(activeStroke);draw();}});
        canvas.addEventListener('pointermove', event => {if(!start)return;const end=point(event);if(activeStroke)activeStroke.points.push(imagePoint(end));else selected={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};draw();});
        canvas.addEventListener('pointerup', event => {if(!start)return;const end=point(event);if(activeStroke){activeStroke.points.push(imagePoint(end));activeStroke=null;}else{selected={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};if(selected.w<5||selected.h<5)selected=null;}start=null;draw();});
        canvas.addEventListener('pointercancel',()=>{start=null;activeStroke=null;draw();});
        function setMode(value){mode=value;overlay.querySelector('[data-action="crop"]').setAttribute('aria-pressed',String(value==='crop'));overlay.querySelector('[data-action="pen"]').setAttribute('aria-pressed',String(value==='pen'));}
        overlay.querySelector('[data-action="crop"]').onclick=()=>setMode('crop');
        overlay.querySelector('[data-action="pen"]').onclick=()=>setMode('pen');
        overlay.querySelector('[data-action="undo"]').onclick=()=>{strokes.pop();draw();};
        overlay.querySelector('[data-action="rotate"]').onclick=()=>{angle=(angle+90)%360;selected=null;draw();};
        overlay.querySelector('[data-action="reset"]').onclick=()=>{selected=null;draw();};
        overlay.querySelector('[data-action="cancel"]').onclick=()=>close(null);
        overlay.querySelector('[data-action="apply"]').onclick=()=>{
          draw();const crop=selected || {x:0,y:0,w:canvas.width,h:canvas.height};
          const fullWidth=angle%180!==0?image.naturalHeight:image.naturalWidth, scale=fullWidth/canvas.width;
          const out=document.createElement('canvas');out.width=Math.max(1,Math.round(crop.w*scale));out.height=Math.max(1,Math.round(crop.h*scale));
          const output=out.getContext('2d');output.translate(-crop.x*scale,-crop.y*scale);output.translate(canvas.width*scale/2,canvas.height*scale/2);output.rotate(angle*Math.PI/180);output.drawImage(image,-image.naturalWidth/2,-image.naturalHeight/2);drawStrokes(output);
          out.toBlob(blob=>{if(!blob){overlay.remove();reject(new Error('画像を保存できません。'));return;}close(new File([blob],'edited.jpg',{type:'image/jpeg'}));},'image/jpeg',0.92);
        };
        draw();
      });
    } finally { URL.revokeObjectURL(url); }
  };
});
