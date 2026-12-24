# Báo cáo kiểm thử camera YOLO realtime

## 1. Nguyên nhân

Luồng hiện tại đi từ tab Camera giữa thanh điều hướng qua camera sau và texture video của Expo GL. App vẽ preview bằng GPU và lấy mẫu toàn khung **240 × 320 RGBA** để gửi qua Express `/api/ai/live-frame` đến FastAPI `/detect-frame`. Shader áp dụng cùng hướng ảnh cho preview và frame suy luận, gồm hiệu chỉnh 180° trên Android theo thiết bị đã báo hình bị ngược trước đó. FastAPI đảo thứ tự hàng pixel của OpenGL, chuyển RGBA thành RGB rồi chạy `ai-server/best.pt`.

YOLO đã trả `xyxy` theo kích thước ảnh RGB đầu vào, sau khi Ultralytics xử lý phần resize và letterbox nội bộ. FastAPI chuẩn hóa tọa độ về 0–1, Express chuyển tiếp JSON, app áp dụng phép chiếu crop ở giữa preview. Mỗi box, class ID, tên và confidence đi chung trong một đối tượng. Tên class lấy từ `model.names`.

**Lỗi gán `metal` đã tái hiện bằng model thật.** Trên ảnh chai đứng riêng, model trả `plastic 91,09%`. Trong ảnh ghép `multi-0`, lon ở giữa đúng `metal 81,94%`, chai ở vùng trên bị YOLO gán `metal 64,46%`, giấy ở dưới bị bỏ sót. Gọi Ultralytics độc lập trên ảnh đó cho cùng class ID, confidence và tọa độ trong sai số làm tròn. Đường ảnh trực tiếp và đường Express cũng trả cùng danh sách detection trên cả bảy ảnh được đối chiếu. Lỗi ở ca này xuất hiện trước khi app vẽ overlay. [Ảnh tái hiện](realtime-ai-multi-0.png) · [JSON trả về](realtime-ai-multi-0.json)

Sáu ảnh ghép đổi vị trí chai, lon và giấy cho **6/18 vị trí đúng** ở cấu hình hiện tại. Các ảnh ghép dùng ảnh có sẵn trong bộ dữ liệu, với phần vật thể thu nhỏ, rìa ghép và nền nhân tạo. Chúng giúp tái hiện lỗi trong điều kiện có nhiều vật nhưng chưa đại diện cho video điện thoại thật. Hướng camera theo từng thiết bị, ảnh hưởng của ánh sáng, che khuất và nguyên nhân mạng gián đoạn trên điện thoại vẫn cần đo trực tiếp.

## 2. Đã sửa

| File | Vai trò |
| --- | --- |
| `app/(tabs)/camera.tsx` | Box dùng đúng các trường hiển thị của detection; class ID được giữ ở luồng suy luận và log. |
| `hooks/useLiveWasteDetection.ts` | Tách nhịp gửi AI tối đa 10 lượt/giây khỏi vòng vẽ preview. Giữ một request đang chờ. Gắn `frame_id` theo phiên, kiểm tra ID và kích thước trả về, bỏ kết quả quá 650 ms, hủy request khi đóng phiên. Thêm log tùy chọn cho kết quả thô và overlay. |
| `utils/liveDetections.ts` | Ghép box theo mức chồng lấp và quản lý lịch sử theo từng vật trong phiên. Khi class nhảy một lần, giữ nguyên bộ box, class và confidence đã xác nhận từ lượt trước. Đổi class sau lần thứ hai liên tiếp. Tạo ID mới nếu liên kết mơ hồ. Quy đổi tọa độ để vẽ trong phần preview nhìn thấy. |
| `backend/routes/classifyRoutes.js` | Chuyển tiếp mã frame đến FastAPI cùng với payload RGBA; endpoint phân loại ảnh hiện có tiếp tục đi theo luồng riêng. |
| `ai-server/main.py` | Trả lại mã frame nếu bên gửi có cung cấp. Giữ model, cấu hình suy luận mặc định, mapping và ngưỡng confidence 0,40. |
| `tests/liveDetections.test.mts`, `tests/liveCameraSession.test.mjs` | Kiểm tra hình học, lịch sử nhãn riêng, thứ tự phản hồi, lỗi mạng và đóng/mở phiên. |

Tab giữa, camera sau, quyền camera, cấu hình portrait và trạng thái foreground vẫn dùng cơ chế có sẵn trong Expo Router và màn Camera. Bộ theo dõi xử lý lỗi thoáng qua. Nếu model nhận sai ổn định qua nhiều frame, app sẽ phản ánh dự đoán đó.

## 3. Kiểm thử

| Ca | Loại kiểm thử | Kết quả |
| --- | --- | --- |
| Một chai nhựa | YOLO thật, ảnh mẫu | `plastic 91,09%`. |
| Chai, lon và giấy đổi vị trí | YOLO thật, 6 ảnh ghép | 6/18 vị trí đúng. JSON của đường gọi trực tiếp và đường app khớp trên cả 6 ảnh. |
| Nhảy nhãn thoáng qua, hai box sát nhau | Dữ liệu giả lập | Chuỗi chai `plastic → metal → plastic` giảm từ 2 lần đổi nhãn xuống 0. Nhãn sai thoáng qua giữ bộ kết quả liền trước trong một lượt, còn đổi nhãn kéo dài được hiển thị ở phản hồi thứ hai. |
| Che khuất một lượt và liên kết mơ hồ | Dữ liệu giả lập | Box bị che biến mất. ID có thể được nối lại sau một lượt nếu vị trí khớp. Ca chồng lấp mơ hồ tạo ID mới. |
| Giữa và bốn góc | Dữ liệu giả lập | Tọa độ quy đổi đúng và box ngoài vùng nhìn thấy bị loại. |
| Mạng chậm, ID cũ, mất mạng, mở lại | Hook thật với mạng và GL giả lập | Chỉ có một request đang chờ. Kết quả quá tuổi hoặc sai ID bị bỏ. Lượt lỗi được thử lại bằng frame mới. Phản hồi sau khi đóng phiên không cập nhật overlay. |
| Payload sai độ dài | HTTP thật qua Express | HTTP 400. |
| Bundle Android | Metro, Expo Go | HTTP 200. |
| Camera, GPU thiết bị và mạng Wi‑Fi thực tế | Chưa kiểm thử trực tiếp | Không có phiên điều khiển điện thoại hoặc clip thực tế có cả ba vật để đo. Máy chủ hiện chạy trên CPU. |

Lệnh kiểm thử ở thư mục gốc:

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/liveDetections.test.mts tests/liveCameraSession.test.mjs
node node_modules/eslint/bin/eslint.js 'app/(tabs)/camera.tsx' hooks/useLiveWasteDetection.ts utils/liveDetections.ts
node --check backend/routes/classifyRoutes.js
git diff --check
```

Đã kiểm tra TypeScript theo phạm vi màn Camera, hook và bộ theo dõi. Các kiểm thử HTTP dùng Python `urllib` để gửi dữ liệu RGBA qua Express và ảnh PNG cùng pixel đến FastAPI. Kiểm tra độc lập gọi `YOLO("ai-server/best.pt").predict(...)` với `imgsz=320, conf=.4, iou=.5, max_det=10`.

## 4. Ví dụ kết quả

JSON thật, lược các trường thời gian để dễ đọc:

```json
{
  "frame_id": "multi-0",
  "image_width": 240,
  "image_height": 320,
  "count": 2,
  "detections": [
    {
      "class_id": 5,
      "label": "metal",
      "confidence": 0.8194,
      "box": {"x1": 0.4361181894938151, "y1": 0.35727615356445314, "x2": 0.7390462239583333, "y2": 0.6379913330078125}
    },
    {
      "class_id": 5,
      "label": "metal",
      "confidence": 0.6446,
      "box": {"x1": 0.09884976545969645, "y1": 0.03689932823181152, "x2": 0.2633948961893717, "y2": 0.3389139652252197}
    }
  ]
}
```

Box thứ nhất nằm ở lon. Box thứ hai nằm ở chai. Cả hai cùng có `class_id=5` ngay trong đầu ra của YOLO.

## 5. Hiệu năng

Đo **32 request nối tiếp** với ảnh ghép 240 × 320 trên Windows, Intel Core i5‑6300U, YOLO chạy CPU. Có 32 phản hồi thành công.

| Chỉ số | p50 | p95 |
| --- | ---: | ---: |
| Express → YOLO → client thử nghiệm, từ cùng máy tính | 109 ms | 416 ms |
| Thời gian suy luận báo từ FastAPI | 99 ms | 404 ms |

Với độ trễ p50, một client nối tiếp có thể nhận khoảng 9 phản hồi/giây trong điều kiện đo. FPS preview, FPS nhận diện trên điện thoại và độ trễ từ camera thật đến lúc màn hình vẽ box chưa được đo. Thử cấu hình suy luận 512 trên sáu ảnh ghép đạt **10/18** so với **6/18** ở 320, nhưng trung vị xử lý trực tiếp tăng từ **48 ms lên 94 ms**. Giữ cấu hình 320 vì tập thử nhỏ và còn thiếu clip thật. Nếu tiếp tục huấn luyện, nên bổ sung cảnh thật có chai nhựa, lon và giấy xuất hiện cùng nhau ở nhiều kích thước, ánh sáng và mức che khuất.

## 6. Chạy lại trên Windows

Mở ba terminal. Trong terminal AI, dùng Python 3.11 có thư viện từ `ai-server/requirements.txt`. Đường dẫn dưới đây là bản Python đã dùng để kiểm thử trên máy này.

```powershell
Set-Location 'D:\NGUYEN PHUC AN\NodeJS\DaNang-Recycle-Hub\ai-server'
$pythonExe = "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe"
& $pythonExe -B -m uvicorn main:app --host 0.0.0.0 --port 8000
```

```powershell
Set-Location 'D:\NGUYEN PHUC AN\NodeJS\DaNang-Recycle-Hub\backend'
npm.cmd run dev
```

```powershell
Set-Location 'D:\NGUYEN PHUC AN\NodeJS\DaNang-Recycle-Hub'
$env:EXPO_PUBLIC_AI_DEBUG = '1' # Bỏ dòng này khi không cần log từng frame
npx.cmd expo start --go --lan --port 8087
```

Điện thoại và máy tính dùng cùng Wi‑Fi. `EXPO_PUBLIC_API_URL` trong `.env` trỏ về địa chỉ LAN của backend, ví dụ `http://192.168.1.39:5000`. Mở Expo Go bằng QR của Metro rồi vào tab **Camera**. Nếu các server đã chạy, chỉ mở lại các tiến trình cần nạp thay đổi. Khi bật debug, Metro ghi `[camera-ai]` gồm mã frame, kích thước, hướng, tọa độ, kết quả thô, dữ liệu overlay và độ trễ request. Log chỉ chứa metadata và dự đoán. Luồng này dùng được với Expo Go và bundle Android đã được kiểm tra.
