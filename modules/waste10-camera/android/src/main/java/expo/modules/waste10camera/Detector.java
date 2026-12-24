package expo.modules.waste10camera;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.SystemClock;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.FloatBuffer;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

final class Detector implements AutoCloseable {
    static final int N=640;
    static final float CONF=.40f;
    static final String PT_SHA="4cbe082df2f897919ac5a52e94afa74c34c180d837cff9ce9c48244c1a4678ee";
    static final String ONNX_SHA="6f921481d3922587533109ee9314aafe662647a3f1e674640f65ee65fa3f78f4";
    static final String[] NAMES={"Electronics","biological","cardboard","clothes","glass","metal","paper","plastic","shoes","trash"};
    static final String[] VI={"Điện tử","Hữu cơ","Bìa carton","Quần áo","Thủy tinh","Kim loại","Giấy","Nhựa","Giày dép","Khác"};
    final OrtEnvironment env=OrtEnvironment.getEnvironment();
    final OrtSession session;

    Detector(Context c) throws Exception {
        byte[] bytes;
        try (InputStream in = c.getAssets().open("waste10_v2_plus_640.onnx"); ByteArrayOutputStream sink=new ByteArrayOutputStream()) {
            byte[] block=new byte[65536]; int n;
            while((n=in.read(block))!=-1) sink.write(block,0,n);
            bytes=sink.toByteArray();
        }
        byte[] check=MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder hex=new StringBuilder();
        for(byte b:check)hex.append(String.format(Locale.ROOT,"%02x",b&255));
        if(!ONNX_SHA.equals(hex.toString()))throw new IllegalStateException("Sai mã kiểm tra model");
        try(OrtSession.SessionOptions o=new OrtSession.SessionOptions()) {
            o.setIntraOpNumThreads(Math.max(1,Math.min(4,Runtime.getRuntime().availableProcessors())));
            o.setInterOpNumThreads(1);
            session=env.createSession(bytes,o);
        }
        if(!session.getInputNames().contains("images") || !session.getOutputNames().contains("output0"))throw new IllegalStateException("Sai cấu trúc model");
    }

    static final class Box {
        final int cls;
        final float conf,x,y,r,b;
        Box(int c,float s,float l,float t,float rr,float bb){cls=c;conf=s;x=l;y=t;r=rr;b=bb;}
        JSONObject log() throws Exception {
            return new JSONObject().put("class_id",cls).put("label",NAMES[cls]).put("confidence",conf)
                    .put("box_xyxy_source_normalized",new JSONArray(Arrays.asList(x,y,r,b)));
        }
    }

    static final class Trial {
        final boolean capped;
        final int stageW,stageH,innerW,innerH,left,top;
        final float[][] raw;
        final Bitmap modelInput;
        final List<Box> boxes;
        final double prepMs, inferMs;
        Trial(boolean c,int sw,int sh,int iw,int ih,int l,int t,float[][] rr,Bitmap im,List<Box> list,double a,double b){
            capped=c;stageW=sw;stageH=sh;innerW=iw;innerH=ih;left=l;top=t;raw=rr;modelInput=im;boxes=list;prepMs=a;inferMs=b;
        }
        JSONObject log() throws Exception {
            JSONArray a=new JSONArray();
            for(Box b:boxes)a.put(b.log());
            return new JSONObject().put("mode",capped?"cap512":"native")
                    .put("pre_letterbox_width",stageW).put("pre_letterbox_height",stageH)
                    .put("letterbox",new JSONObject().put("out_width",N).put("out_height",N)
                         .put("resized_width",innerW).put("resized_height",innerH).put("pad_left",left)
                         .put("pad_top",top).put("fill_rgb",114))
                    .put("conf_threshold",CONF).put("nms_iou",IOU).put("preprocess_ms",prepMs).put("inference_ms",inferMs)
                    .put("raw_output_shape",new JSONArray(Arrays.asList(1,raw.length,raw[0].length)))
                    .put("detections",a);
        }
    }

    Trial infer(Bitmap original, boolean cap512) throws Exception {
        long start=SystemClock.elapsedRealtimeNanos();
        Bitmap stage=original;
        if(cap512 && Math.max(original.getWidth(),original.getHeight())>512){
            float f=512f/Math.max(original.getWidth(),original.getHeight());
            stage=Bitmap.createScaledBitmap(original,Math.max(1,Math.round(original.getWidth()*f)),
                    Math.max(1,Math.round(original.getHeight()*f)),true);
        }
        int sw=stage.getWidth(),sh=stage.getHeight();
        double scale=Math.min((double)N/sw,(double)N/sh);
        int iw=Math.max(1,(int)Math.rint(sw*scale)), ih=Math.max(1,(int)Math.rint(sh*scale));
        int left=(int)Math.rint((N-iw)/2.0-.1), top=(int)Math.rint((N-ih)/2.0-.1);
        Bitmap resized=Bitmap.createScaledBitmap(stage,iw,ih,true);
        Bitmap input=Bitmap.createBitmap(N,N,Bitmap.Config.ARGB_8888);
        Canvas can=new Canvas(input);can.drawColor(Color.rgb(114,114,114));can.drawBitmap(resized,left,top,null);
        if(resized!=stage && resized!=original)resized.recycle();
        if(stage!=original)stage.recycle();
        int[] pixels=new int[N*N]; input.getPixels(pixels,0,N,0,0,N,N);
        float[] chw=new float[3*N*N];
        for(int i=0;i<pixels.length;i++){
            chw[i]=((pixels[i]>>16)&255)/255f;
            chw[i+pixels.length]=((pixels[i]>>8)&255)/255f;
            chw[i+2*pixels.length]=(pixels[i]&255)/255f;
        }
        long middle=SystemClock.elapsedRealtimeNanos();
        float[][] raw;
        try(OnnxTensor tensor=OnnxTensor.createTensor(env,FloatBuffer.wrap(chw),new long[]{1,3,N,N});
                OrtSession.Result result=session.run(Collections.singletonMap("images",tensor))){
            Object v=result.get("output0").orElseThrow(IllegalStateException::new).getValue();
            if(!(v instanceof float[][][]) || ((float[][][])v).length!=1)throw new IllegalStateException("Sai đầu ra model");
            raw=((float[][][])v)[0];
        }
        long end=SystemClock.elapsedRealtimeNanos();
        List<Box> boxes = postprocess(raw,iw,ih,left,top);
        return new Trial(cap512,sw,sh,iw,ih,left,top,raw,input,boxes,(middle-start)/1e6,(end-middle)/1e6);
    }
    // Canonical YOLO class-specific NMS, matching the checkpoint's one-to-many head.
    static final float IOU=.70f;
    static List<Box> postprocess(float[][] raw, int iw,int ih,int left,int top){
        if(raw.length!=4+NAMES.length || raw[0].length==0)throw new IllegalStateException("Sai dạng đầu ra YOLO");
        for(float[] v:raw)if(v.length!=raw[0].length)throw new IllegalStateException("Sai kích thước đầu ra YOLO");
        ArrayList<Box> candidates=new ArrayList<>();
        for(int i=0;i<raw[0].length;i++){
            int best=0; float score=raw[4][i];
            for(int c=1;c<NAMES.length;c++)if(raw[4+c][i]>score){score=raw[4+c][i];best=c;}
            if(!(score>CONF)||!Float.isFinite(score))continue;
            float x=raw[0][i],y=raw[1][i],w=raw[2][i],h=raw[3][i];
            if(!Float.isFinite(x)||!Float.isFinite(y)||!(w>0)||!(h>0)||!Float.isFinite(w)||!Float.isFinite(h))continue;
            candidates.add(new Box(best,score,x-w*.5f,y-h*.5f,x+w*.5f,y+h*.5f));
        }
        candidates.sort((a,b)->Float.compare(b.conf,a.conf));
        ArrayList<Box> selected=new ArrayList<>(), result=new ArrayList<>();
        for(Box b:candidates){
            boolean drop=false;
            for(Box old:selected)if(b.cls==old.cls && iou(b,old)>IOU){drop=true;break;}
            if(drop)continue;
            selected.add(b);
            float x=clip((b.x-left)/iw), y=clip((b.y-top)/ih);
            float r=clip((b.r-left)/iw), t=clip((b.b-top)/ih);
            if(r>x && t>y)result.add(new Box(b.cls,b.conf,x,y,r,t));
            if(selected.size()>=1000)break;
        }
        return result;
    }
    private static float iou(Box a,Box b){
        float z=Math.max(0f,Math.min(a.r,b.r)-Math.max(a.x,b.x))*Math.max(0f,Math.min(a.b,b.b)-Math.max(a.y,b.y));
        return z/Math.max(1e-9f,(a.r-a.x)*(a.b-a.y)+(b.r-b.x)*(b.b-b.y)-z);
    }
    private static float clip(float a){return Math.max(0f,Math.min(1f,a));}
    @Override public void close() throws Exception { session.close(); }
}
