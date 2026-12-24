# Tool gợi ý bài bán rác

Tool LangChain gọi API Express `POST /api/listings/suggestions`. Chạy backend trước để thử với bài đăng trong MongoDB. Tool có thể gọi trực tiếp bằng `.invoke()` và không cần khóa API của mô hình.

Chạy các lệnh sau trong thư mục `agentic-rag` bằng PowerShell.

```powershell
py -3.11 -m venv .venv-win
.\.venv-win\Scripts\Activate.ps1
.\.venv-win\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-win\Scripts\python.exe -c "from waste_listing_tool import suggest_waste_listings; print(suggest_waste_listings.invoke({'material': 'lon nhôm', 'origin': {'lat': 16.0678, 'lng': 108.2208}, 'radius_km': 5, 'min_weight_kg': 2}))"
```

Địa chỉ API mặc định là `http://localhost:5000`. Nếu backend chạy ở cổng khác, đặt biến môi trường `WASTE_LISTINGS_API_BASE_URL` trước khi gọi tool. Để thử theo khu vực, truyền `{'district': 'Hải Châu'}`. Kết quả theo bán kính cần bài đã duyệt có tọa độ thu gom.

## Chạy LangGraph

Cài lại từ `requirements.txt` để bổ sung LangGraph, rồi thử hai nhánh trong PowerShell.

```powershell
.\.venv-win\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-win\Scripts\python.exe -c "from listing_graph import listing_graph; print(listing_graph.invoke({'near_me': True, 'filters': {'material': 'plastic'}}))"
.\.venv-win\Scripts\python.exe -c "from listing_graph import listing_graph; print(listing_graph.invoke({'near_me': True, 'filters': {'material': 'plastic', 'district': 'Hải Châu'}}))"
```

Lệnh đầu trả `needs_location` và hai lựa chọn. Sau khi người dùng cung cấp vị trí, gọi lại graph với bộ lọc ban đầu và thêm `origin` (gồm `lat`, `lng`) hoặc `district`. Có khu vực hoặc địa chỉ thì tool lọc theo chữ. Có `origin` thì tool tính khoảng cách theo `radius_km`. Lệnh thứ hai cần backend đang chạy và trả `success` cùng danh sách bài, có thể là danh sách rỗng.

## Chạy FastAPI
```python -m uvicorn chat_api:app --host 127.0.0.1 --port 8001 --reload```

## Tìm bài bằng câu tiếng Việt

Cài các gói từ `requirements.txt`. Tool đọc `GROQ_API_KEY` và `GROQ_LISTING_MODEL` từ file `.env` ở thư mục gốc dự án. Nếu đã đặt biến trong PowerShell, giá trị trong PowerShell được ưu tiên.

```powershell
python listing_query.py "Tìm ít nhất 2 kg nhựa quanh tôi trong 5 km" --parse-only
python listing_query.py "Tìm ít nhất 2 kg nhựa quanh tôi trong 5 km"
python listing_query.py "Tìm ít nhất 2 kg nhựa quanh tôi trong 15 km" --origin 16.11 108.218881
```

Lệnh đầu chỉ in bộ lọc. Lệnh thứ hai hỏi vị trí nếu chưa có. Lệnh cuối gọi backend với tọa độ thử. Tọa độ được cấp riêng qua `--origin` theo thứ tự vĩ độ, kinh độ.

## Nạp hướng dẫn tái chế lên Supabase

1. Chạy nội dung `supabase/waste_guides.sql` trong SQL Editor của project Supabase.
2. Thêm `JINA_API_KEY` và `SUPABASE_SECRET_KEY` vào file `.env` ở thư mục gốc. Với khóa Supabase dạng JWT cũ, dùng `SUPABASE_SERVICE_ROLE_KEY`. Script dùng `SUPABASE_URL` hoặc `EXPO_PUBLIC_SUPABASE_URL` hiện có. Chỉ dùng các khóa bí mật ở phía backend.
3. Chạy trong thư mục `agentic-rag`.

```powershell
python ingest_waste_guides.py
```

Script đọc `data/waste_guides.json`, tạo embedding 1024 chiều bằng `jina-embeddings-v3` với tác vụ `retrieval.passage` và upsert theo ID. Khi viết tool tìm kiếm, tạo embedding câu hỏi bằng cùng model, cùng số chiều và tác vụ `retrieval.query`.

## Tìm hướng dẫn bằng tiếng Việt

Chạy nội dung `supabase/match_waste_guides.sql` trong SQL Editor của cùng project Supabase. Các hướng dẫn đã nạp có thể tìm ngay sau khi tạo hàm.

```powershell
python waste_guide_tool.py "Vỏ chai nước ngọt còn nửa chai thì đem giao luôn được không?" --material plastic --limit 3
```

Tool đọc cấu hình từ `.env` gốc và trả danh sách `guides` theo điểm cosine giảm dần, kèm nội dung và nguồn. Kết quả gồm các đoạn gần nhất trong nhóm đã chọn. Kiểm tra kết quả trên nhiều câu hỏi trước khi chọn ngưỡng liên quan.

### Trả lời bằng LangGraph và OpenAI

Thêm `OPENAI_API_KEY` vào `.env` ở thư mục gốc và cài các gói từ `requirements.txt`.
Graph dùng `gpt-6.1-sol` qua Responses API. Có thể đặt `OPENAI_GUIDE_MODEL` để đổi model.

```powershell
python -X utf8 waste_guide_graph.py "Vỏ chai nước ngọt còn nửa chai thì đem giao luôn được không?" --material plastic
```

Graph trả `status`, `answer` và `sources`. Nguồn được lấy từ kết quả Supabase theo ID mà model chọn. Khi không có đoạn hỗ trợ, graph trả `no_evidence`.

### Chạy chatbot với cả hai nhánh

Graph chung dùng OpenAI để đọc câu hỏi và chọn nhánh hướng dẫn, nhánh tìm bài hoặc cả hai. Khi tìm gần người dùng mà thiếu vị trí, phần `listing` trả `needs_location` và phần `guide` vẫn có thể trả câu trả lời kèm nguồn.

```powershell
python -X utf8 recycle_chat_graph.py "Tìm lon nhôm gần tôi và chỉ tôi cách chuẩn bị trước khi giao"
python -X utf8 recycle_chat_graph.py "Tìm ít nhất 2 kg nhựa trong bán kính 15 km quanh tôi và chỉ tôi cách chuẩn bị chai nhựa" --origin 16.11 108.218881
```

Khi đã có vị trí, gọi lại với cùng câu hỏi và tọa độ theo thứ tự vĩ độ, kinh độ. Bật Express để thực hiện nhánh tìm bài khi đã đủ bộ lọc.

### Kiểm thử bộ nhớ hội thoại trong MongoDB

FastAPI dùng `MONGO_URI` từ `.env` ở thư mục gốc. Collection là `chat_sessions` trong database của URI. Đặt `CHAT_MONGO_DB` nếu muốn chọn database riêng.

```powershell
python -m pip install -r requirements.txt
python -m uvicorn chat_api:app --host 127.0.0.1 --port 8001
```

FastAPI xác minh JWT mobile bằng `JWT_SECRET` trong `.env` gốc, cùng giá trị
với Express. Lấy `token` từ `POST http://127.0.0.1:5000/api/login` hoặc luồng
Google của app. Trong Postman, chọn **Authorization → Bearer Token** và dùng
cùng token cho các lượt gửi đến `POST http://127.0.0.1:8001/api/chat`.

```json
{"query": "Tìm ít nhất 2 kg nhựa gần tôi trong 5 km"}
```

Khi phản hồi có `needs_location: true`, gửi request thứ hai đến cùng địa chỉ:

```json
{"origin": {"lat": 16.11, "lng": 108.218881}}
```

Có thể gửi `{"district": "Hải Châu"}` để tìm theo khu vực. Bật Express trước ca tìm bài.
Mỗi tài khoản có một document bộ nhớ tại `chat_sessions` với `_id` dạng
`memory:<userId>`. Document chỉ giữ bộ lọc chờ, bộ lọc và mã bài tìm gần nhất,
cùng chủ đề hướng dẫn gần nhất. Tin nhắn hiển thị trong phiên mở màn chat.
Backend không ghi bản chép các lượt chat mới hay tọa độ `origin`.

Sau khi tìm thành công, phiên lưu `last_search` gồm bộ lọc và mã bài trả về. Để thử chỉnh bán kính, gửi câu `Tìm ít nhất 2 kg nhựa gần tôi trong 15 km` cùng `origin`. Gửi tiếp JSON sau với cùng tọa độ:

```json
{"query": "Thu hẹp còn 5 km", "origin": {"lat": 16.11, "lng": 108.218881}}
```

Lượt sau giữ điều kiện nhựa và tối thiểu 2 kg, rồi chạy lại truy vấn ở bán kính 5 km. Nếu bỏ `origin` khi chỉnh một lượt tìm đã dùng tọa độ, API hỏi lại vị trí.

Bạn cũng có thể hỏi về một bài trong danh sách vừa trả bằng số thứ tự:

```json
{"query": "Bài đầu tiên giá bao nhiêu một ký?"}
```

API dùng mã bài trong `last_search.listing_ids` để lấy giá và trạng thái hiện tại, rồi trả `message` và `listing_detail`. Lượt hỏi chi tiết dùng ID đã lưu nên không cần gửi lại tọa độ.

Để thử nối tiếp hướng dẫn, hỏi về chai nhựa rồi gửi câu `Còn nắp thì sao?`.
API `GET /api/chat/state` trả trạng thái chờ vị trí của tài khoản hiện tại.

### Mở trợ lý trong app

Dùng nút trò chuyện ở góc dưới bên phải trang chủ. App gọi Express qua
`EXPO_PUBLIC_API_URL`. Express chuyển các request chat sang FastAPI tại
`http://127.0.0.1:8001` theo mặc định. Nếu hai dịch vụ chạy ở hai máy khác nhau,
đặt `RECYCLE_CHAT_SERVICE_URL` trong `.env` gốc thành URL FastAPI mà Express truy cập được.
Khởi động lại cả hai backend sau khi cập nhật. Khi dùng điện thoại, đặt
`EXPO_PUBLIC_API_URL` thành URL Express mà điện thoại truy cập được rồi tải lại Expo.

### Tạo lịch thu gom nháp từ một tin nhắn

Chạy cả Express và FastAPI. Trong Postman, dùng Bearer Token và gửi
`POST /api/pickup-schedules/:listingId/:otherUserId/draft` đến Express với
body `{"messageId":"<ID tin nhắn hẹn>"}`. Express xác minh quyền đọc tin
nhắn rồi gọi LangGraph. Graph chạy tool LangChain `extract_pickup_schedule`
với OpenAI, sau đó kiểm tra thời gian trước khi trả ngày giờ và địa chỉ nháp.
Khi AI không tìm thấy địa chỉ, Express dùng địa chỉ của bài đăng làm gợi ý.
Gửi lời hẹn, xác nhận và nhắc lịch vẫn do API lịch thu gom xử lý.
## Đánh giá Agentic RAG bằng DeepEval

Trong agentic-rag, kích hoạt .venv-win và chạy:

```powershell
python -m pip install -r requirements-eval.txt
python -X utf8 evaluate_rag.py --limit 1
python -X utf8 evaluate_rag.py
```

Script gọi trực tiếp graph với cấu hình .env của trợ lý (OpenAI, Jina, Supabase,
MongoDB). Không cần chạy FastAPI. Các lần gọi API có thể tính phí.
Đặt DEEPEVAL_JUDGE_MODEL để đổi model chấm (mặc định gpt-4o-mini).

Trong 8 lượt mẫu, 4 lượt có câu hỏi hướng dẫn. DeepEval chấm mức liên quan
của câu trả lời, mức bám sát tài liệu và mức liên quan của các đoạn truy xuất.
Ngưỡng thử nghiệm là 0,7 cho từng chỉ số. Với câu hỏi kết hợp, chỉ phần
hướng dẫn được gửi cho model chấm. Điểm trung bình chỉ gồm các lượt chấm
được, xem n và số lượt fail/error trong eval-results/*.json.

Script kiểm tra riêng tên tool, ID tài liệu, nguồn trích dẫn, bộ lọc và
yêu cầu vị trí. Lượt thu hẹp bán kính dùng kết quả lượt trước trong bộ nhớ,
không kiểm tra lưu phiên MongoDB. Danh sách trống vẫn có thể đạt nếu gọi đúng
tool và bộ lọc. Mã thoát 1 nếu có lượt không đạt hoặc lỗi.

Các lượt 5–7 cần Express đang chạy và kết nối MongoDB. Từ thư mục gốc,
chạy `npm --prefix backend start` ở terminal riêng. Nếu Express ở máy khác,
đặt `WASTE_LISTINGS_API_BASE_URL` trong .env gốc (URL gốc, không thêm /api).
Trong agentic-rag, chạy `python -X utf8 evaluate_rag.py --start 5 --limit 3`
để chấm lại nhóm này. Lượt 6 bị bỏ qua nếu lượt 5 chưa có trạng thái tìm kiếm.
Contextual Relevancy thử lại một lần với yêu cầu đầu ra ngắn khi timeout
hoặc vượt độ dài. Báo cáo ghi context_retry_cause nếu có thử lại.

