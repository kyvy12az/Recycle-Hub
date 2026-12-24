package expo.modules.waste10camera;

import android.graphics.Bitmap;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.Image;
import android.os.Build;
import java.nio.ByteBuffer;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;

final class Frame {
    final int cameraW,cameraH,w,h,rotation;
    final long ts, seq;
    final double yMean,yDark,lapVar;
    final int[][] strides;
    final Rect cameraCrop, usedCrop;
    final byte[] i420;
    final JSONObject cameraMetadata;
    Frame(Image image,int rotation,long sequence,JSONObject capture) {
        if(image.getFormat()!=ImageFormat.YUV_420_888) throw new IllegalArgumentException("Không phải ảnh YUV_420_888");
        cameraW=image.getWidth();cameraH=image.getHeight();
        cameraCrop=new Rect(image.getCropRect());
        usedCrop=new Rect((cameraCrop.left+1)&~1,(cameraCrop.top+1)&~1,cameraCrop.right&~1,cameraCrop.bottom&~1);
        w=usedCrop.width();h=usedCrop.height();
        if(w<2 || h<2)throw new IllegalArgumentException("Khung camera quá nhỏ");
        this.rotation=rotation;ts=image.getTimestamp();seq=sequence;cameraMetadata=capture;
        Image.Plane[] p=image.getPlanes();
        strides=new int[3][2];
        i420=new byte[w*h+w*h/2];
        for(int k=0;k<3;k++){
            strides[k][0]=p[k].getRowStride();strides[k][1]=p[k].getPixelStride();
            int div=k==0?1:2;
            int off=k==0?0:w*h+(k-1)*w*h/4;
            copy(p[k],usedCrop.left/div,usedCrop.top/div,w/div,h/div,off,i420);
        }
        double sum=0,lapSum=0,squares=0;int dark=0,n=0;
        for (int y=2;y<h-2;y+=4) for (int x=2;x<w-2;x+=4) {
            int i=y*w+x,a=i420[i]&255;
            int l=4*a-(i420[i-1]&255)-(i420[i+1]&255)-(i420[i-w]&255)-(i420[i+w]&255);
            sum+=a; if(a<45)dark++; lapSum+=l; squares+=(double)l*l; n++;
        }
        yMean=n>0?sum/n:0; yDark=n>0?(double)dark/n:0;
        lapVar=n>0?Math.max(0,squares/n-lapSum*lapSum/(n*(double)n)):0;
    }
    private static void copy(Image.Plane plane,int x,int y,int w,int h,int off,byte[] out){
        ByteBuffer p=plane.getBuffer().duplicate();int start=p.position();
        int row=plane.getRowStride(),stride=plane.getPixelStride();
        for(int r=0;r<h;r++){
            int i=start+(y+r)*row+x*stride;
            if(stride==1){
                p.position(i);p.get(out,off+r*w,w);
            }else{
                for(int c=0;c<w;c++)out[off+r*w+c]=p.get(i+c*stride);
            }
        }
    }
    Bitmap decode(){
        int[] pixels=new int[w*h];int uv=w*h, vv=uv+w*h/4;
        for(int y=0;y<h;y++){
            int row=y*w, cRow=(y/2)*(w/2);
            for(int x=0;x<w;x++){
                int offset=cRow+x/2,l=Math.max(0,(i420[row+x]&255)-16);
                int cb=(i420[uv+offset]&255)-128,cr=(i420[vv+offset]&255)-128;
                int r=clip((298*l+409*cr+128)>>8);
                int g=clip((298*l-100*cb-208*cr+128)>>8);
                int b=clip((298*l+516*cb+128)>>8);
                pixels[row+x]=0xff000000|(r<<16)|(g<<8)|b;
            }
        }
        Bitmap im=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
        if(rotation==0)return im;
        Matrix spin=new Matrix(); spin.postRotate(rotation);
        Bitmap turn=Bitmap.createBitmap(im,0,0,w,h,spin,false);
        if(turn!=im)im.recycle();
        return turn;
    }
    JSONObject info()throws Exception {
        JSONArray st=new JSONArray();
        for(int[] p:strides)st.put(new JSONArray(Arrays.asList(p[0],p[1])));
        JSONObject j=new JSONObject()
            .put("sequence",seq).put("sensor_timestamp_ns",ts).put("camera_frame_width",cameraW)
            .put("camera_frame_height",cameraH).put("camera_crop_ltrb",rect(cameraCrop))
            .put("copied_crop_ltrb",rect(usedCrop)).put("raw_i420_width",w).put("raw_i420_height",h)
            .put("rotation_clockwise_to_upright",rotation).put("plane_row_and_pixel_strides_Y_U_V",st)
            .put("format","Android YUV_420_888, exported as packed I420 (Y then U then V)")
            .put("decode","BT.601 limited range integer (diagnostic path)")
            .put("luma_mean",yMean).put("fraction_of_luma_under_45",yDark)
            .put("sampled_luma_laplacian_variance",lapVar)
            .put("capture_metadata",cameraMetadata==null?JSONObject.NULL:cameraMetadata)
            .put("device",Build.MANUFACTURER+" "+Build.MODEL).put("android_api",Build.VERSION.SDK_INT);
        return j;
    }
    static JSONArray rect(Rect r){return new JSONArray(Arrays.asList(r.left,r.top,r.right,r.bottom));}
    private static int clip(int a){return Math.max(0,Math.min(255,a));}
}
