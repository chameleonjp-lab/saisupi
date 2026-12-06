import {formatTime,t,getLanguage} from './i18n/index.js';

const labels = {
  ja:['結果画像を保存','保存した画像をXの投稿に添付できます。','結果画像を作成できませんでした。もう一度お試しください。'],
  en:['Save result image','Attach the saved image to your X post.','Could not create the result image. Please try again.'],
  es:['Guardar imagen del resultado','Adjunta la imagen guardada a tu publicación en X.','No se pudo crear la imagen. Inténtalo de nuevo.'],
  'pt-BR':['Salvar imagem do resultado','Anexe a imagem salva à sua publicação no X.','Não foi possível criar a imagem. Tente novamente.'],
  'zh-Hans':['保存结果图片','请将已保存的图片附到 X 帖子中。','无法生成结果图片，请重试。'],
  fr:['Enregistrer l’image du résultat','Joignez l’image enregistrée à votre publication sur X.','Impossible de créer l’image. Réessayez.'],
  de:['Ergebnisbild speichern','Hänge das gespeicherte Bild an deinen X-Beitrag an.','Das Ergebnisbild konnte nicht erstellt werden. Bitte versuche es erneut.'],
  ko:['결과 이미지 저장','저장한 이미지를 X 게시물에 첨부하세요.','결과 이미지를 만들지 못했습니다. 다시 시도해 주세요.'],
  ru:['Сохранить изображение результата','Прикрепите сохранённое изображение к записи в X.','Не удалось создать изображение. Повторите попытку.'],
  it:['Salva immagine del risultato','Allega l’immagine salvata alla pubblicazione su X.','Impossibile creare l’immagine. Riprova.'],
  'zh-Hant':['儲存結果圖片','請將已儲存的圖片附加到 X 貼文。','無法建立結果圖片，請重試。'],
  id:['Simpan gambar hasil','Lampirkan gambar yang disimpan ke postingan X.','Gambar hasil tidak dapat dibuat. Coba lagi.'],
  tr:['Sonuç görselini kaydet','Kaydedilen görseli X gönderine ekle.','Sonuç görseli oluşturulamadı. Tekrar dene.'],
  vi:['Lưu ảnh kết quả','Đính kèm ảnh đã lưu vào bài đăng trên X.','Không thể tạo ảnh kết quả. Hãy thử lại.'],
  th:['บันทึกภาพผลลัพธ์','แนบภาพที่บันทึกไว้ในโพสต์บน X','สร้างภาพผลลัพธ์ไม่ได้ โปรดลองอีกครั้ง'],
};
export const shareImageLabels = () => labels[getLanguage()] ?? labels.en;

export function imageData({result, name, best, newBest}) {
  return {
    title:t('サイスピ'), heading:t('結果'), scoreLabel:t('スコア'),
    retired:result.retired, score:result.retired ? t('リタイア') : formatTime(result.scoreCentiseconds),
    nameLabel:t('名前'), name:name || '—', countLabel:t('達成数'), count:`${result.completedTargetCount}/10`,
    bestLabel:t('自己ベスト'), best:formatTime(best), hasBest:Number.isSafeInteger(best) && best >= 0,
    newBest:newBest ? t('自己ベストを更新し、ランキングへ登録しました') : '',
    detail:t('スコア詳細'), detailCaption:t('1〜10の達成タイム'),
    rows:Array.from({length:10}, (_,i) => {
      const entry = result.targetTimings.find(row => row.index === i+1);
      return {index:i+1, completed:entry?.completed === true, score:formatTime(entry?.scoreCentiseconds)};
    }),
  };
}

// This image is a transparent render of the actual gameplay meshes, regenerated offline.
const modelImageUrl=new URL('../assets/result-share-models.png',import.meta.url);
let modelImageRequest=null;
function loadModelImage(){
  if(!modelImageRequest)modelImageRequest=new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error('Gameplay model artwork unavailable'));
    image.src=modelImageUrl.href;
  }).catch(error=>{modelImageRequest=null;throw error;});
  return modelImageRequest;
}

export async function renderResultImage(data) {
  const models=await loadModelImage();
  const canvas = document.createElement('canvas');
  canvas.width=1200; canvas.height=1060;
  const ctx=canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const box=(x,y,w,h,r,fill,stroke)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.lineWidth=2;ctx.strokeStyle=stroke;ctx.stroke();}
  };
  const text=(value,x,y,size,color,width,align='left',weight=700)=>{
    ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';
    for(let s=size;s>=14;s-=2){
      ctx.font=`${weight} ${s}px system-ui, -apple-system, "Noto Sans CJK JP", "Noto Sans", sans-serif`;
      if(ctx.measureText(value).width<=width)break;
    }
    ctx.fillText(value,x,y,width);
  };
  const gold='#ffdc7a', light='#fff4d1', muted='#aab5c9';
  const bg=ctx.createLinearGradient(0,0,1200,1060);bg.addColorStop(0,'#1d2638');bg.addColorStop(1,'#101723');
  ctx.fillStyle='#0a0e16';ctx.fillRect(0,0,1200,1060);
  box(26,26,1148,1008,36,bg,'#896f3a');
  text(data.title,68,76,36,gold,800, 'left',900);
  text(data.heading,68,135,53,light,850,'left',900);
  ctx.drawImage(models,766,29,351,206.84);
  box(68,238,1064,160,22,'#111823','#736444');
  text(data.scoreLabel,600,274,27,muted,990,'center');
  text(data.score,600,340,92,data.retired?'#ffb3a9':gold,990,'center',900);
  const summary = [
    [data.nameLabel,data.name],
    [data.countLabel,data.count],
    [data.bestLabel,data.hasBest?data.best:'—'],
  ];
  for(let i=0;i<3;i++){
    const x=68+i*358;
    box(x,428,348,106,16,'#2a374d');
    text(summary[i][0],x+174,458,24,muted,320,'center');
    text(summary[i][1],x+174,503,36,light,324,'center',900);
  }
  if(data.newBest)text(data.newBest,600,573,30,gold,1050,'center');
  ctx.fillStyle='#354157';ctx.fillRect(68,610,1064,2);
  text(data.detail,68,644,34,light,550);
  text(data.detailCaption,1132,644,24,muted,476,'right');
  for(let i=0;i<10;i++){
    const {index,completed,score}=data.rows[i];
    const x=68+(i%2)*540,y=676+Math.floor(i/2)*62;
    box(x,y,524,53,12,completed?'#3a3840':'#111823');
    text(String(index),x+16,y+27,24,completed?light:muted,90);
    text(score,x+507,y+27,30,completed?gold:muted,390,'right',900);
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob => {
    if (blob?.type === 'image/png' && blob.size>0) resolve(blob);
    else reject(new Error('PNG encoding failed'));
  },'image/png'));
}

export function resultSharePayload(data,file,pageUrl) {
  const score=data.retired?`${data.score} (${data.count})`:data.score;
  const text=`${data.title} | ${data.heading}: ${score}`;
  return {title:data.title,text,url:pageUrl,files:[file]};
}

export function resultXIntent(text, url) {
  const intent=new URL('https://x.com/intent/post');
  intent.searchParams.set('text',text);
  intent.searchParams.set('url',url);
  return intent.href;
}
