package com.somniel.sur.metabolic;

import android.app.Activity;
import android.graphics.*;
import android.view.Window;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import org.json.JSONArray;
import java.util.Arrays;

/** Only the app-owned CSS background is projected into the status safe area.
 * No screen/WebView pixel capture, no user content, no storage or network.
 * The actual WebView remains inset below status/cutout/navigation/IME.
 */
final class StatusSurface extends FrameLayout {
  static final int N=64;
  private final Window window;
  private final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
  private final Paint contrastPaint=new Paint();
  private final Bitmap strip=Bitmap.createBitmap(N,1,Bitmap.Config.ARGB_8888);
  private int[] colors=new int[N];
  private int top, scrimAlpha, scrimColor;
  private boolean hasPalette, darkIcons, active;
  private String queued;
  private long lastApply;
  private final Runnable applyQueued=()->{String next=queued;queued=null;if(active&&next!=null){lastApply=android.os.SystemClock.uptimeMillis();receive(next);}};
  void foreground(boolean value){active=value;if(!active){removeCallbacks(applyQueued);queued=null;}}
  void submit(String raw){if(!active||raw==null||raw.length()>1024)return;queued=raw;removeCallbacks(applyQueued);
    long elapsed=android.os.SystemClock.uptimeMillis()-lastApply;postDelayed(applyQueued,Math.max(0,250-elapsed));}
  StatusSurface(Activity a) {
    super(a); window=a.getWindow(); setWillNotDraw(false); setBackgroundColor(Color.BLACK);
    Arrays.fill(colors,Color.rgb(41,75,131)); // bundled first-paint CSS, before the trusted page renders
    setColors(colors.clone());
  }
  void insetTop(int top) { if(this.top!=top){this.top=Math.max(0,top);invalidate();} }
  private void receive(String raw) {
    try {
      if(raw==null || raw.length()>1024)return;
      JSONArray a=new JSONArray(raw); if(a.length()!=N)return;
      int[] next=new int[N];
      for(int i=0;i<N;i++){Object value=a.get(i);if(!(value instanceof Integer)&&!(value instanceof Long))return;
        long c=((Number)value).longValue();if(c<0||c>0xffffff)return;next[i]=0xff000000|(int)c;}
      if(!hasPalette||!Arrays.equals(colors,next)){hasPalette=true;setColors(next);}
    } catch(Exception ignored) {}
  }
  private static double linear(int n) {
    double v=n/255.0;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);
  }
  private static double luminance(int c) {
    return .2126*linear(Color.red(c))+.7152*linear(Color.green(c))+.0722*linear(Color.blue(c));
  }
  private static int blend(int c,int target,int alpha) {
    int inv=255-alpha;
    return Color.rgb((Color.red(c)*inv+Color.red(target)*alpha+127)/255,
      (Color.green(c)*inv+Color.green(target)*alpha+127)/255,
      (Color.blue(c)*inv+Color.blue(target)*alpha+127)/255);
  }
  private static int need(int[] values,boolean dark) {
    // Choose minimum translucent protection needed for 4.5:1 even at the
    // darkest/lightest background sample; no opaque system bar or hard seam.
    int target=dark?Color.WHITE:Color.BLACK;
    for(int a=0;a<=255;a++){
      boolean ok=true;
      for(int c:values){double L=luminance(blend(c,target,a));
        if((dark?(L+.05)/.05:1.05/(L+.05))<4.5){ok=false;break;}}
      if(ok)return a;
    }
    return 255;
  }
  private void setColors(int[] next) {
    colors=next;strip.setPixels(colors,0,N,0,0,N,1);
    int light=need(colors,false),dark=need(colors,true);
    double avg=0;for(int c:colors)avg+=luminance(c);avg/=N;
    darkIcons=dark<light||(dark==light && avg>=.18);
    scrimAlpha=darkIcons?dark:light;scrimColor=darkIcons?Color.WHITE:Color.BLACK;
    WindowInsetsController control=window.getInsetsController();
    if(control!=null)control.setSystemBarsAppearance(darkIcons?WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS:0,
      WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
    invalidate();
  }
  @Override protected void onDraw(Canvas canvas) {
    super.onDraw(canvas); if(top<=0||getWidth()<=0)return;
    canvas.drawBitmap(strip,null,new Rect(0,0,getWidth(),top),paint);
    if(scrimAlpha>0) {
      int color=(scrimColor&0xffffff)|(scrimAlpha<<24);
      // Icons sit within the protected area; gently fade before the exact
      // app edge so the underlying theme has no abrupt border.
      contrastPaint.setShader(new LinearGradient(0,0,0,top,
        new int[]{color,color,scrimColor&0xffffff},new float[]{0f,.78f,1f},Shader.TileMode.CLAMP));
      canvas.drawRect(0,0,getWidth(),top,contrastPaint);
    }
  }
  /**
   * Generates 64 colors exclusively from CSS background styles, not from
   * DOM text, user photos, screen pixels or external URLs. Script is a native
   * wrapper capability and never added to the signed web bundle itself.
   */
  static final String SCRIPT = """
    (()=>{if(window.top!==window.self||!window.SurChromeMessage)return;
    let timer=0,epoch=0,last='';
    const split=s=>{const a=[];let depth=0,q='',p=0;for(let i=0;i<s.length;i++){
      const c=s[i];if(q){if(c===q&&s[i-1]!=='\\\\')q='';continue}if(c==='"'||c==="'"){q=c;continue}
      if(c==='(')depth++;else if(c===')')depth--;else if(c===','&&!depth){a.push(s.slice(p,i).trim());p=i+1}
    }a.push(s.slice(p).trim());return a};
    const addStops=(g,items)=>{if(items.length<2)return false;
      for(let i=0;i<items.length;i++){const v=items[i],m=v.match(/^(.*)\\s+(-?[0-9.]+)%$/);
        const pos=m?Math.max(0,Math.min(1,Number(m[2])/100)):i/(items.length-1);g.addColorStop(pos,m?m[1]:v)}
      return true};
    const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>{void update(++epoch)},80)};
    async function update(id){try{
      if(document.hidden||!document.body||!document.documentElement)return;
      const css=getComputedStyle(document.body),root=getComputedStyle(document.documentElement);
      const c=document.createElement('canvas');c.width=64;c.height=1;
      const x=c.getContext('2d',{willReadFrequently:true}),w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
      x.fillStyle=root.getPropertyValue('--bg').trim()||'#294b83';x.fillRect(0,0,64,1);
      x.fillStyle=css.backgroundColor;x.fillRect(0,0,64,1);
      for(const layer of split(css.backgroundImage).reverse()){
        if(layer==='none')continue;
        const img=layer.match(/^url\\(["']?(data:image\\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+)["']?\\)$/i);
        if(img&&img[1].length<=65536){
          // Only a CSS-embedded static image, never IMG or other content.
          const picture=new Image();picture.src=img[1];await picture.decode();
          if(id!==epoch)return;
          if(picture.width>0&&picture.height>0&&picture.width<=4096&&picture.height<=4096)
            x.drawImage(picture,0,0,picture.width,Math.min(1,picture.height),0,0,64,1);
          continue;
        }
        try {
          if(layer.startsWith('linear-gradient(')){
            const a=split(layer.slice(16,-1)),m=a[0].match(/^(-?[0-9.]+)deg$/);
            const theta=(m?Number(m[1]):180)*Math.PI/180;if(m)a.shift();
            const dx=Math.sin(theta),dy=-Math.cos(theta),length=Math.abs(w*dx)+Math.abs(h*dy);
            x.save();x.setTransform(64/w,0,0,1,0,0);
            const g=x.createLinearGradient(w/2-dx*length/2,h/2-dy*length/2,w/2+dx*length/2,h/2+dy*length/2);
            if(addStops(g,a)){x.fillStyle=g;x.fillRect(0,0,w,1)}x.restore();
          }else if(layer.startsWith('radial-gradient(')){
            const a=split(layer.slice(16,-1)),m=a[0].match(/^(?:ellipse\\s+)?([0-9.]+)%\\s+([0-9.]+)px\\s+at\\s+([0-9.]+)%\\s+(-?[0-9.]+)px$/);
            if(!m)continue;a.shift();const rx=Number(m[1])*w/100,ry=Number(m[2]),cx=Number(m[3])*w/100,cy=Number(m[4]);
            if(rx<=0||ry<=0)continue;x.save();x.setTransform(64*rx/w,0,0,ry,64*cx/w,cy);
            const g=x.createRadialGradient(0,0,0,0,0,1);if(addStops(g,a)){x.fillStyle=g;x.fillRect(-cx/rx,-cy/ry,w/rx,1/ry)}x.restore();
          }
        }catch(e){x.setTransform(1,0,0,1,0,0)}
      }
      if(id!==epoch)return;
      x.setTransform(1,0,0,1,0,0);
      const p=x.getImageData(0,0,64,1).data,a=[];
      for(let i=0;i<p.length;i+=4)a.push(p[i]*65536+p[i+1]*256+p[i+2]);
      const msg=JSON.stringify(a);if(msg!==last){last=msg;window.SurChromeMessage.postMessage(msg)}
    }catch(e){}}
    const init=()=>{schedule();new MutationObserver(schedule).observe(document.documentElement,{
      attributes:true,attributeFilter:['data-theme','data-page','data-plan-screen','data-app-ready']});
      window.addEventListener('resize',schedule,{passive:true});
      document.addEventListener('visibilitychange',()=>{if(!document.hidden){last='';schedule()}});
      window.addEventListener('load',schedule,{once:true});
      try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',schedule)}catch(e){}
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
    })();
  """;
}
