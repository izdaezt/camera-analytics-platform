# v3: nhận diện khuôn mặt chính xác và chặt hơn (2026-12-25)

Yêu cầu chủ dự án: "cần model nhận diện khuôn mặt bảo mật và chính xác hơn nữa; khi đăng ký thì cần nhiều hình ảnh hơn hoặc cần quay video để nhận dạng".

| AC | Ưu tiên | Khi ... thì ... |
|----|---|---|
| AC55 | Must | đăng ký (quản trị và tự đăng ký /join) có "Quay khuôn mặt": hướng dẫn lần lượt nhìn thẳng, trái, phải, ngẩng, cúi; tự chụp khung đạt chất lượng, hiện tiến độ từng tư thế; dùng được ở màn 375px, song ngữ |
| AC56 | Must | tải một file video lên thì trình duyệt tự trích và chọn khung, cùng tiêu chí; video không được gửi lên server |
| AC57 | Must | khung không đúng 1 mặt, mặt quá nhỏ, mờ, quá tối/sáng thì bị loại kèm lý do hướng dẫn |
| AC58 | Must | đăng ký mới cần ít nhất `ENROLL_MIN_PHOTOS` (mặc định 5) ảnh đạt; mọi ảnh phải cùng một người, không thì báo lỗi và không lưu gì; server kiểm, không tin trình duyệt |
| AC59 | Should | người đăng ký ít ảnh hơn yêu cầu được đánh dấu "cần bổ sung ảnh" |
| AC60 | Must | có model nhúng khuôn mặt chính xác hơn SFace, chọn được ở trang Model, giấy phép ghi rõ |
| AC61 | Must | đổi model nhúng thì tạo lại đặc trưng từ ảnh đã lưu, không bắt đăng ký lại |
| AC62 | Must | ngưỡng khớp theo từng model; khi hai người giống nhau sát nút thì không cho vào (khoảng cách tối thiểu giữa người thứ nhất và thứ hai) |
