package expo.modules.waste10camera;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ImageFormat;
import android.graphics.Paint;
import android.graphics.RectF;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Size;
import android.view.Display;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.Surface;
import android.view.View;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/**
 * Camera and overlay for the Android camera tab. The drawing and detections are from
 * the very same YUV frame, not from separate preview and inference timelines.
 * No network, capture files, or JavaScript pixel transfer.
 */
public final class CameraSurface extends View {
    public interface Listener {
        void state(String phase,String message);
        void frame(String debugJson);
        void objectSelected(String label);
    }
    private static final int MIN_INFERENCE_SPACING_MS=120;
    private static final int BOX_GREEN=0xff4ade80;

    private final Listener listener;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private boolean requestedActive;
    private volatile boolean debugFrames;
    private volatile Session session;
    private Bitmap displayed;
    private Detector.Trial displayedTrial;
    private String downLabel, clickedLabel;
    private float downX, downY;

    public CameraSurface(Context context,Listener listener){
        super(context);
        this.listener=listener;
        setKeepScreenOn(false);
        setClickable(true);
    }
    public void setRequestedActive(boolean value){
        requestedActive=value;
        sync();
    }
    public void setDebugFrames(boolean value){debugFrames=value;}

    @Override protected void onAttachedToWindow(){super.onAttachedToWindow();sync();}
    @Override protected void onDetachedFromWindow(){stop();super.onDetachedFromWindow();}
    @Override protected void onWindowVisibilityChanged(int visibility){
        super.onWindowVisibilityChanged(visibility);
        if(listener!=null)sync();
    }
    private void sync(){
        if(!requestedActive || !isAttachedToWindow() || getWindowVisibility()!=VISIBLE){
            stop();
        }else if(session==null){
            if(getContext().checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
                post(()->{if(requestedActive && isAttachedToWindow())listener.state("error","Chưa cấp quyền Camera.");});
                return;
            }
            keepAwake(true);
            Display screen=getDisplay();
            int displayRotation=screen==null?Surface.ROTATION_0:screen.getRotation();
            int displayDegrees=displayRotation==Surface.ROTATION_90?90:displayRotation==Surface.ROTATION_180?180:displayRotation==Surface.ROTATION_270?270:0;
            Session next=new Session(displayDegrees);
            session=next;
            post(()->{if(current(next))listener.state("opening","Đang mở camera và nạp V2 Plus…");});
            next.start();
        }
    }
    private void keepAwake(boolean on){setKeepScreenOn(on);}
    private boolean current(Session s){return session==s && s.alive.get() && isAttachedToWindow();}
    private void stop(){
        Session previous=session;
        session=null;
        keepAwake(false);
        if(previous!=null)previous.requestClose();
        displayed=null;
        displayedTrial=null;
        invalidate();
    }

    private final class Session {
        final HandlerThread cameraThread=new HandlerThread("Waste10-Camera2");
        final HandlerThread workerThread=new HandlerThread("Waste10-ONNX");
        final AtomicBoolean alive=new AtomicBoolean(true);
        final AtomicBoolean workerBusy=new AtomicBoolean(false);
        final int displayDegrees;
        Handler camera;
        Handler worker;
        volatile Detector detector;
        CameraDevice cameraDevice;
        CameraCaptureSession capture;
        ImageReader reader;
        boolean opening;
        int rotation;
        long sequence,skipped,lastRun;
        boolean firstShown;
        String cameraId;

        Session(int displayDegrees){this.displayDegrees=displayDegrees;}

        void start(){
            cameraThread.start(); workerThread.start();
            camera=new Handler(cameraThread.getLooper());
            worker=new Handler(workerThread.getLooper());
            worker.post(()->{
                Detector acquired=null;
                try {
                    if(!alive.get())return;
                    acquired=new Detector(getContext().getApplicationContext());
                    if(alive.get()){
                        detector=acquired;
                        acquired=null;
                    }
                }catch(Exception|LinkageError e){fail("Không nạp được V2 Plus",e);}
                finally {closeDetector(acquired);}
            });
            camera.post(this::openCamera);
        }
        @SuppressLint("MissingPermission")
        void openCamera(){
            if(!alive.get())return;
            try{
                CameraManager manager=getContext().getSystemService(CameraManager.class);
                if(manager==null)throw new IllegalStateException("Không có CameraManager");
                CameraCharacteristics selected=null;
                for(String id:manager.getCameraIdList()){
                    CameraCharacteristics c=manager.getCameraCharacteristics(id);
                    Integer facing=c.get(CameraCharacteristics.LENS_FACING);
                    if(facing!=null && facing==CameraCharacteristics.LENS_FACING_BACK){
                        cameraId=id;selected=c;break;
                    }
                }
                if(selected==null)throw new IllegalStateException("Không tìm thấy camera sau");
                StreamConfigurationMap map=selected.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if(map==null)throw new IllegalStateException("Camera không có cấu hình luồng");
                Size size=chooseYuvSize(map.getOutputSizes(ImageFormat.YUV_420_888));
                Integer orientation=selected.get(CameraCharacteristics.SENSOR_ORIENTATION);
                rotation=((orientation==null?0:orientation)-displayDegrees+360)%360;
                int[] af=selected.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
                boolean continuous=false;
                if(af!=null)for(int n:af)if(n==CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)continuous=true;
                final boolean continuousFocus=continuous;
                reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
                reader.setOnImageAvailableListener(this::onFrame,camera);
                opening=true;
                manager.openCamera(cameraId,new CameraDevice.StateCallback(){
                    @Override public void onOpened(CameraDevice device){
                        opening=false;
                        if(!alive.get()||reader==null){device.close();finishCameraThread();return;}
                        cameraDevice=device;
                        startCapture(device,continuousFocus);
                    }
                    @Override public void onDisconnected(CameraDevice device){
                        opening=false; device.close();
                        if(cameraDevice==device)cameraDevice=null;
                        if(alive.get())fail("Camera đã ngắt kết nối",null);
                        else finishCameraThread();
                    }
                    @Override public void onError(CameraDevice device,int error){
                        opening=false; device.close();
                        if(cameraDevice==device)cameraDevice=null;
                        if(alive.get())fail("Camera Android báo lỗi ("+error+")",null);
                        else finishCameraThread();
                    }
                },camera);
            }catch(Exception e){
                opening=false;
                fail("Không mở được camera",e);
            }
        }
        @SuppressWarnings("deprecation")
        void startCapture(CameraDevice device,boolean continuousFocus){
            try{
                Surface sink=reader.getSurface();
                CaptureRequest.Builder request=device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                request.addTarget(sink);
                request.set(CaptureRequest.CONTROL_MODE,CaptureRequest.CONTROL_MODE_AUTO);
                if(continuousFocus)request.set(CaptureRequest.CONTROL_AF_MODE,CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                device.createCaptureSession(Collections.singletonList(sink),new CameraCaptureSession.StateCallback(){
                    @Override public void onConfigured(CameraCaptureSession configured){
                        if(!alive.get() || cameraDevice!=device){configured.close();return;}
                        capture=configured;
                        try{capture.setRepeatingRequest(request.build(),null,camera);}
                        catch(Exception e){fail("Không chạy được luồng camera",e);}
                    }
                    @Override public void onConfigureFailed(CameraCaptureSession configured){
                        configured.close();
                        fail("Camera không hỗ trợ luồng YUV đã chọn",null);
                    }
                },camera);
            }catch(Exception e){fail("Không tạo được luồng YUV",e);}
        }
        void onFrame(ImageReader source){
            Image frame=null;
            boolean ownsWorker=false;
            try {
                frame=source.acquireLatestImage();
                if(frame==null)return;
                long number=++sequence, now=SystemClock.elapsedRealtime();
                Detector loaded=detector;
                if(!alive.get()||loaded==null||now-lastRun<MIN_INFERENCE_SPACING_MS||!workerBusy.compareAndSet(false,true)){
                    skipped++;return;
                }
                ownsWorker=true;lastRun=now;
                long dropped=skipped;
                Frame raw=new Frame(frame,rotation,number,null);
                boolean accepted=worker.post(()->{
                    try{
                        if(!alive.get())return;
                        Bitmap base=raw.decode();
                        Detector.Trial result=loaded.infer(base,false);
                        result.modelInput.recycle();
                        String debug=debugFrames?debugPayload(raw,base,result,dropped):null;
                        boolean posted=post(()->{
                            if(!current(this)){base.recycle();return;}
                            displayed=base;
                            displayedTrial=result;
                            invalidate();
                            if(!firstShown){firstShown=true;listener.state("ready","V2 Plus đang nhận diện trên máy.");}
                            if(debug!=null)listener.frame(debug);
                        });
                        if(!posted)base.recycle();
                    }catch(Exception|LinkageError e){fail("Không xử lý được khung camera",e);}
                    finally{workerBusy.set(false);}
                });
                if(accepted)ownsWorker=false;
            }catch(Exception e){
                if(alive.get())fail("Không đọc được ảnh Camera2",e);
            }finally{
                if(frame!=null)frame.close();
                if(ownsWorker)workerBusy.set(false);
            }
        }
        String debugPayload(Frame frame,Bitmap bitmap,Detector.Trial trial,long dropped){
            try{
                JSONObject j=new JSONObject().put("frame",frame.info()).put("source_width_upright",bitmap.getWidth())
                        .put("source_height_upright",bitmap.getHeight()).put("dropped_before_inference",dropped)
                        .put("checkpoint_sha256",Detector.PT_SHA).put("onnx_sha256",Detector.ONNX_SHA)
                        .put("model",trial.log());
                return j.toString();
            }catch(Exception ignored){return null;}
        }
        void fail(String note,Throwable why){
            if(!alive.get())return;
            String msg=why==null?note:note+" ("+why.getClass().getSimpleName()+")";
            post(()->{if(current(this)){
                listener.state("error",msg);
                CameraSurface.this.stop();
            }});
        }
        void requestClose(){
            if(!alive.getAndSet(false))return;
            camera.post(()->{
                if(capture!=null){capture.close();capture=null;}
                if(cameraDevice!=null){cameraDevice.close();cameraDevice=null;}
                if(reader!=null){reader.close();reader=null;}
                // During openCamera keep its callback looper alive so onOpened can close the new device.
                if(!opening)finishCameraThread();
                else camera.postDelayed(this::finishCameraThread,5000);
            });
            worker.post(()->{Detector d=detector;detector=null;closeDetector(d);});
            workerThread.quitSafely();
        }
        void finishCameraThread(){cameraThread.quitSafely();}
    }

    private static void closeDetector(Detector d){
        if(d!=null)try{d.close();}catch(Exception ignored){}
    }
    static Size chooseYuvSize(Size[] sizes){
        if(sizes==null||sizes.length==0)throw new IllegalStateException("Camera không hỗ trợ YUV");
        Size best=sizes[0];double bestLoss=Double.POSITIVE_INFINITY;
        for(Size s:sizes){
            int w=s.getWidth(),h=s.getHeight();
            double loss=Math.abs(w-1280)+1.35*Math.abs(h-720)+((w>1920||h>1080)?6000:0);
            if(loss<bestLoss){best=s;bestLoss=loss;}
        }
        return best;
    }
    private float dp(float n){return n*getResources().getDisplayMetrics().density;}
    private RectF previewBounds(Bitmap bitmap) {
        float scale=Math.min((float)getWidth()/bitmap.getWidth(),(float)getHeight()/bitmap.getHeight());
        float w=scale*bitmap.getWidth(),h=scale*bitmap.getHeight();
        float x=(getWidth()-w)*.5f,y=(getHeight()-h)*.5f;
        return new RectF(x,y,x+w,y+h);
    }
    private String objectAt(float x,float y) {
        Bitmap bitmap=displayed; Detector.Trial trial=displayedTrial;
        if(bitmap==null||bitmap.isRecycled()||trial==null)return null;
        RectF bounds=previewBounds(bitmap);
        String label=null;
        float best=Float.POSITIVE_INFINITY;
        for(Detector.Box box:trial.boxes){
            float left=bounds.left+box.x*bounds.width(),right=bounds.left+box.r*bounds.width();
            float top=bounds.top+box.y*bounds.height(),bottom=bounds.top+box.b*bounds.height();
            paint.setTextSize(dp(12));
            float width=paint.measureText(String.format(Locale.US,"%s %.0f%%",Detector.VI[box.cls],box.conf*100f))+dp(10);
            float tagX=Math.max(0,Math.min(left,getWidth()-width)),tagY=Math.max(bounds.top,top-dp(20));
            boolean tag=x>=tagX&&x<=tagX+width&&y>=tagY&&y<=tagY+dp(20);
            boolean body=x>=left&&x<=right&&y>=top&&y<=bottom;
            float rank=tag?-1:(right-left)*(bottom-top);
            if((tag||body)&&rank<=best){best=rank;label=Detector.NAMES[box.cls];}
        }
        return label;
    }
    @Override public boolean onTouchEvent(MotionEvent event) {
        switch(event.getActionMasked()){
            case MotionEvent.ACTION_DOWN:
                downX=event.getX();downY=event.getY();downLabel=objectAt(downX,downY);
                return downLabel!=null;
            case MotionEvent.ACTION_UP:
                if(downLabel==null)return false;
                float slop=ViewConfiguration.get(getContext()).getScaledTouchSlop();
                if(Math.hypot(event.getX()-downX,event.getY()-downY)<=slop){
                    clickedLabel=downLabel;
                    performClick();
                }
                downLabel=null;
                return true;
            case MotionEvent.ACTION_CANCEL: downLabel=null;return true;
            default: return downLabel!=null;
        }
    }
    @Override public boolean performClick() {
        super.performClick();
        if(clickedLabel==null)return false;
        String label=clickedLabel;
        clickedLabel=null;
        listener.objectSelected(label);
        return true;
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        canvas.drawColor(0xff080c13);
        Bitmap bitmap=displayed; Detector.Trial trial=displayedTrial;
        if(bitmap==null||bitmap.isRecycled()||trial==null||getWidth()==0||getHeight()==0)return;
        RectF bounds=previewBounds(bitmap);
        float w=bounds.width(),h=bounds.height(),x=bounds.left,y=bounds.top;
        paint.setColor(0xffffffff);paint.setStyle(Paint.Style.FILL);
        canvas.drawBitmap(bitmap,null,bounds,paint);
        List<Detector.Box> boxes=trial.boxes;
        for(Detector.Box b:boxes){
            float lx=x+b.x*w,ty=y+b.y*h,rx=x+b.r*w,by=y+b.b*h;
            int c=BOX_GREEN;
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(3));paint.setColor(c);
            canvas.drawRect(lx,ty,rx,by,paint);
            String text=String.format(Locale.US,"%s %.0f%%",Detector.VI[b.cls],b.conf*100f);
            paint.setStyle(Paint.Style.FILL);paint.setTextSize(dp(12));
            float tw=paint.measureText(text)+dp(10),lx0=Math.max(0,Math.min(lx,getWidth()-tw)),ty0=Math.max(y,ty-dp(20));
            canvas.drawRect(lx0,ty0,lx0+tw,ty0+dp(20),paint);
            paint.setColor(0xff07130d);canvas.drawText(text,lx0+dp(5),ty0+dp(14),paint);
        }
    }
}
