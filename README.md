# DaNang Recycle Hub

Ứng dụng di động hỗ trợ nhận diện, phân loại rác theo thời gian thực bằng YOLO và kết nối người bán vật liệu tái chế với người thu gom tại Đà Nẵng. Trợ lý AI giúp người dùng tra cứu hướng dẫn tái chế và tìm bài đăng phù hợp.

## Chức năng trong ứng dụng

### Từ phân loại đến thu gom

1. **Nhận diện rác.** Mở camera để xem khung nhận diện, tên loại rác, độ tin cậy và hướng dẫn xử lý. Khi đăng bán, người dùng có thể chụp ảnh hoặc chọn ảnh có sẵn rồi kiểm tra kết quả phân loại.
2. **Đăng bán.** Người bán nhập khối lượng từng loại vật liệu, xem giá dự kiến, chọn địa chỉ trên bản đồ và thời gian thu gom.
3. **Tìm và nhận đơn.** Người thu gom xem danh sách bài bán, mở chi tiết và nhận đơn. Hai bên có thể nhắn tin, dùng AI tạo lịch hẹn nháp rồi gửi và xác nhận lịch. Hệ thống nhắc trước 30 phút và khi đến giờ hẹn.
4. **Theo dõi và thanh toán.** Hai bên theo dõi trạng thái đơn, vị trí người thu gom và kết quả cân. Khi thanh toán thành công, hệ thống ghi giao dịch mua và bán, cập nhật số dư ví và cộng Điểm Xanh.

### Tra cứu, tài khoản và cộng đồng

- **Trợ lý tái chế** trả lời câu hỏi kèm nguồn và tìm bài bán theo loại vật liệu, khối lượng, khu vực hoặc bán kính. Người dùng có thể hỏi tiếp “Còn trong 5 km thì sao?” để thu hẹp kết quả.
- **Bản đồ và kiến thức** giúp người dùng tra cứu điểm thu gom, đọc bài hướng dẫn và tham gia thảo luận.
- **Tài khoản** hỗ trợ đăng ký, đăng nhập, khôi phục mật khẩu, quản lý hồ sơ, bài đã đăng, thông báo và lịch sử hoạt động.
- **Ví và phần thưởng** có các màn hình nạp tiền, rút tiền, lịch sử giao dịch, đổi quà bằng Điểm Xanh, lịch sử đổi quà và bảng xếp hạng.

### Trang quản trị

Quản trị viên có thể xem danh sách người dùng, khóa hoặc mở khóa tài khoản và cập nhật trạng thái bài đăng. Hai tab thống kê dùng chung API `GET /api/admin/management/stats` có xác thực quản trị viên.

| Tab | Dữ liệu hiển thị |
| --- | --- |
| Dashboard | Tổng người dùng, số dư ví, bài đăng, đơn hoàn tất, khối lượng thu gom, giao dịch bán hôm nay và đăng ký mới |
| Analytics | So sánh tháng hiện tại với cả tháng trước, biểu đồ 12 tháng, hoạt động 7 ngày và số bài đăng, giao dịch theo giờ trong ngày |

Các mốc thời gian tính theo giờ Việt Nam. Giá trị bán chỉ cộng giao dịch `sale` thành công để tránh tính hai lần cho cùng một đơn. Khối lượng thu gom lấy từ đơn hoàn tất, ưu tiên số cân thực tế và dùng số ước tính khi thiếu. Biểu đồ phân loại dùng khối lượng khai báo trên tất cả bài đăng nên tổng có thể khác lượng đã thu gom.

## Cấu trúc thư mục

```text
DaNang-Recycle-Hub/
├── app/                       Màn hình và tuyến điều hướng Expo Router
│   ├── (tabs)/                Trang chủ, camera, bản đồ, kiến thức và hồ sơ
│   ├── profile/               Bài đã đăng, lịch sử và thông báo
│   ├── seller/                Tải ảnh và theo dõi đơn của người bán
│   └── wallet/                Nạp, rút và xác minh OTP
├── components/                Thành phần giao diện dùng chung
├── constants/                 Hằng số và hướng dẫn xử lý rác
├── contexts/, hooks/, stores/ Trạng thái và logic React dùng chung
├── lib/, utils/, types/       Thư viện, tiện ích và kiểu TypeScript
├── assets/                    Tài nguyên giao diện
├── modules/waste10-camera/    Camera Android và bộ nhận diện ONNX
├── admin/src/                 Trang quản trị React, Vite và Tailwind CSS
├── backend/                   Express, MongoDB, JWT và Socket.IO
│   ├── routes/                Khai báo API
│   ├── controllers/           Xử lý yêu cầu và tổng hợp thống kê
│   ├── models/                Lược đồ dữ liệu Mongoose
│   └── services/              Thanh toán, bảng xếp hạng và dịch vụ nghiệp vụ
├── ai-server/                 FastAPI và trọng số YOLO cho nhận diện ảnh
├── agentic-rag/               FastAPI, LangChain và LangGraph cho trợ lý AI
├── yolo-eval/                 Đánh giá mô hình bằng Ultralytics và FiftyOne
├── tests/                     Kiểm thử logic ứng dụng
└── docs/                      Tài liệu dự án
```

Trợ lý dùng Jina Embeddings để tìm hướng dẫn trong Supabase và gọi Express để tìm bài bán trong MongoDB. Hội thoại được lưu trong `chat_sessions`, lịch hẹn trong `pickup_schedules`.

## Huấn luyện YOLO26n trên Waste10

### 1. Chọn môi trường GPU

Để huấn luyện lại, cần chuẩn bị riêng bộ ảnh và nhãn Waste10. Nếu bản clone chưa có notebook, hãy lấy một trong hai tệp bên dưới từ nhóm dự án. Chọn theo nơi lưu dữ liệu rồi chạy các ô theo thứ tự.

| Môi trường | Notebook | Chuẩn bị |
| --- | --- | --- |
| Google Colab | `waste10-realtime-v2-02-yolo26n-640-colab.ipynb` | Chọn GPU T4, kết nối Google Drive và kiểm tra đường dẫn dữ liệu. Bật `USE_ZIP` nếu dùng `recycle-dataset.zip`. |
| Kaggle | `Waste10-YOLO26n-Kaggle.ipynb` | Bật GPU, thêm một bộ Waste10 dạng thư mục hoặc ZIP. Tải kết quả từ `/kaggle/working/yolo-runs` trước khi kết thúc phiên. |

### 2. Kiểm tra ảnh và nhãn

Thư mục dữ liệu cần có `data.yaml` và năm tập bên dưới. Mỗi tập có `images/` chứa ảnh JPG và `labels/` chứa tệp TXT cùng tên gốc. Số ảnh trong bảng là mốc tham chiếu của notebook. Số lượng thực tế mỗi lần chạy được ghi vào `counts.json`.

| Tập | Số ảnh tham chiếu | Mục đích |
| --- | ---: | --- |
| `train` | 20.355 | Cập nhật trọng số |
| `valid` | 3.497 | Theo dõi chất lượng sau mỗi epoch và chọn checkpoint |
| `test` | 1.792 | Đánh giá mô hình đã chọn |
| `multi` | 50 | Kiểm tra ảnh có ít nhất hai vật thể |
| `negtest` | 100 | Kiểm tra nhận diện nhầm trên ảnh có tệp nhãn rỗng |

Mỗi dòng nhãn YOLO có dạng `class_id x_center y_center width height`. Tọa độ tâm và kích thước khung được chuẩn hóa theo chiều rộng, chiều cao ảnh. Giữ đúng thứ tự 10 lớp khi huấn luyện và khi hiển thị dự đoán.

```text
0 Electronics   1 biological   2 cardboard   3 clothes   4 glass
5 metal         6 paper        7 plastic     8 shoes     9 trash
```

Notebook kiểm tra cặp ảnh và nhãn, ID lớp và tọa độ trước khi tạo cấu hình huấn luyện. Tệp [yolo-eval/data.yaml](yolo-eval/data.yaml) chỉ khai báo tập đánh giá cục bộ.

### 3. Tinh chỉnh mô hình

Khởi tạo từ trọng số có sẵn `yolo26n.pt`. Notebook dùng ảnh 640 × 640, batch 16, AdamW, tốc độ học ban đầu 0,0015 và 2 epoch khởi động. Quá trình chạy tối đa 45 epoch, có thể dừng sớm sau 10 epoch không cải thiện. Nếu thiếu bộ nhớ GPU, giảm `BATCH` xuống 8.

Để mô phỏng cảnh quay điện thoại, quá trình huấn luyện bổ sung ảnh mờ do chuyển động, thay đổi độ sáng, bóng đổ, nhiễu và nén ảnh. Mosaic ghép nhiều ảnh với xác suất 0,30 và được tắt trong 8 epoch cuối.

Mỗi lần chạy có thư mục kết quả riêng. Dùng `train/weights/last.pt` để tiếp tục lần chạy bị gián đoạn và `train/weights/best.pt` để đánh giá. Đặt `RESUME_RUN` theo thư mục đã lưu. Bật `EVAL_ONLY` nếu chỉ cần đánh giá lại.

### 4. Đánh giá và tích hợp

- **Chất lượng phát hiện.** Đọc `mAP50` và `mAP50_95` trên tập test trong `benchmark.json`. Phần kiểm tra bổ sung dùng ngưỡng tin cậy 0,4 và IoU 0,5 để ghép dự đoán với nhãn thật.
- **Độ ổn định.** So sánh precision, recall, khả năng phát hiện vật thể nhỏ và độ trễ trung vị, phân vị 95 trên ảnh gốc, ảnh mờ, thiếu sáng, quá sáng, nén JPEG và che khuất. Dùng `negtest` để kiểm tra báo nhầm.
- **Máy chủ.** [ai-server/main.py](ai-server/main.py) kiểm tra kích thước và SHA-256 của trọng số V2. Khi thay mô hình, cần kiểm thử và cập nhật thông tin xác minh trong mã. Chỉ đổi tên checkpoint thành `V2_best.pt` sẽ không đủ.
- **Android.** [Camera Android](modules/waste10-camera/android/src/main/assets/) hiện tải `waste10_v2_plus_640.onnx`. Bước xuất tùy chọn trong notebook tạo `yolo26n.tflite` và nhãn. Để cập nhật camera hiện tại, cần xuất ONNX tương thích, kiểm tra tensor đầu ra và thứ tự lớp rồi build lại ứng dụng Android.

## Cài đặt và chạy trên Windows

Chuẩn bị Node.js LTS, npm, Python 3.11, Git và một MongoDB đang chạy hoặc một cụm MongoDB Atlas. Mở một cửa sổ PowerShell riêng cho mỗi dịch vụ. Các khối lệnh bên dưới bắt đầu tại thư mục gốc sau khi clone.

### 1. Chuẩn bị dự án

```powershell
git clone https://github.com/kyvy12az/DaNang-Recycle-Hub.git
cd DaNang-Recycle-Hub
Copy-Item .env.example .env
```

Điền `MONGO_URI` và `JWT_SECRET` vào `.env` ở thư mục gốc. Express và dịch vụ Agentic RAG dùng cùng `JWT_SECRET`.

| Biến | Mục đích |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Địa chỉ Express mà thiết bị chạy Expo có thể truy cập |
| `MONGO_URI`, `JWT_SECRET`, `PORT` | Kết nối MongoDB, ký và xác minh JWT, cổng Express |
| `YOLO_URL` | Địa chỉ dịch vụ YOLO, ví dụ `http://127.0.0.1:8000` |
| `RECYCLE_CHAT_SERVICE_URL` | Địa chỉ FastAPI của trợ lý AI, mặc định `http://127.0.0.1:8001` |
| `OPENAI_API_KEY`, `GROQ_API_KEY` | Khóa API cho trợ lý AI và phân tích câu tìm bài |
| `JINA_API_KEY`, `SUPABASE_SECRET_KEY` | Tạo embedding và truy cập kho hướng dẫn |
| `SUPABASE_URL` hoặc `EXPO_PUBLIC_SUPABASE_URL` | Địa chỉ dự án Supabase |
| `ADMIN_WEB_ORIGIN` | Origin của trang quản trị, ví dụ `http://localhost:8080` |

Các biến AI có thể thêm trực tiếp vào `.env` gốc. Xem [.env.example](.env.example) để cấu hình thêm Google OAuth, GitHub OAuth, lưu trữ ảnh, Goong Maps và MoMo khi dùng các chức năng tương ứng. Giữ các khóa bí mật ở phía máy chủ.

### 2. Chạy dịch vụ YOLO

Đặt `YOLO_URL=http://127.0.0.1:8000` trong `.env` gốc để Express dùng tiến trình YOLO được khởi động bằng các lệnh dưới đây.

```powershell
cd ai-server
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### 3. Chạy Express API

```powershell
cd backend
npm install
npm run dev
```

API mặc định chạy tại `http://localhost:5000`.

### 4. Chạy dịch vụ Agentic RAG

```powershell
cd agentic-rag
py -3.11 -m venv .venv-win
.\.venv-win\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-win\Scripts\python.exe -m uvicorn chat_api:app --host 127.0.0.1 --port 8001
```

Nếu Supabase chưa có kho hướng dẫn, làm theo [hướng dẫn Agentic RAG](agentic-rag/README.md) để tạo bảng, nạp embedding và tạo hàm tìm kiếm. Tài liệu này cũng có ví dụ kiểm thử chatbot bằng Postman.

### 5. Chạy ứng dụng di động

Tại **thư mục gốc** của dự án:

```powershell
npm install
npm start
```

Nếu chạy trên điện thoại thật, đặt `EXPO_PUBLIC_API_URL` thành địa chỉ IP nội mạng của máy chạy Express, ví dụ `http://192.168.1.10:5000`, và kết nối hai thiết bị vào cùng mạng. Có thể chạy `npm run android` hoặc `npm run ios` để tạo bản chạy native với bộ công cụ tương ứng.

### 6. Chạy trang quản trị

Tạo `admin/.env.local` với `VITE_API_URL=http://localhost:5000`. Để đăng nhập GitHub, cấu hình thêm `VITE_GITHUB_CLIENT_ID` và các biến GitHub OAuth phía Express.

```powershell
cd admin
npm install
npm run dev
```

Mở `http://localhost:8080`.

## Kiểm tra nhanh

- Mở `http://127.0.0.1:8000/health` để kiểm tra dịch vụ YOLO.
- Dùng Postman gửi `POST http://127.0.0.1:8001/api/chat` với JWT của ứng dụng để thử trợ lý AI.
- Chạy `npm run lint` ở thư mục gốc để kiểm tra mã ứng dụng di động. Chạy `npm test` trong `admin/` để chạy bộ kiểm thử trang quản trị.

Dự án được thực hiện phục vụ học tập và nghiên cứu.
