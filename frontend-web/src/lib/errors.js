import { t } from './i18n'

// [Vietnamese, English] messages for the backend's stable error codes.
const MESSAGES = {
  INVALID_CREDENTIALS: ['Sai tài khoản hoặc mật khẩu.', 'Wrong account or password.'],
  UNAUTHENTICATED: ['Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.', 'Your session has expired, please sign in again.'],
  ACCESS_DENIED: ['Bạn không có quyền thực hiện thao tác này.', 'You are not allowed to do this.'],
  SEAT_NOT_AVAILABLE: ['Ghế này không còn trống.', 'This seat is no longer free.'],
  SEAT_BUSY: ['Ghế đang được xử lý bởi yêu cầu khác, thử lại sau giây lát.', 'The seat is being handled by another request, try again in a moment.'],
  SEAT_OFFERED: ['Ghế đang được giữ cho người trong hàng chờ.', 'This seat is being held for someone on the waitlist.'],
  ALREADY_WAITING: ['Bạn đã ở trong hàng chờ.', 'You are already on the waitlist.'],
  MATCHING_SEAT_AVAILABLE: ['Đang có ghế trống phù hợp, bạn có thể đặt ngay.', 'A suitable seat is free, you can book it now.'],
  NO_SUCH_SEAT: ['Thư viện không có ghế nào đáp ứng các tiêu chí này.', 'The library has no seat that meets these criteria.'],
  USER_HAS_ACTIVE_RESERVATION: ['Bạn đang có một lượt đặt chỗ chưa kết thúc.', 'You already have an open booking.'],
  USER_BANNED: ['Tài khoản đang bị tạm khoá đặt chỗ do điểm uy tín thấp.', 'Booking is suspended for this account because of a low credit score.'],
  INSUFFICIENT_CREDIT: ['Điểm uy tín chưa đủ để đặt chỗ (tối thiểu 60).', 'Your credit score is too low to book (minimum 60).'],
  INVALID_QR_CODE: ['Mã QR không khớp với ghế đã đặt.', 'The QR code does not match the booked seat.'],
  NO_PHYSICAL_PRESENCE: ['Cảm biến chưa phát hiện bạn ngồi vào ghế. Hãy ngồi xuống rồi thử lại.', 'The sensor has not detected you in the seat. Sit down and try again.'],
  RESERVATION_EXPIRED: ['Lượt đặt chỗ đã hết hạn.', 'The booking has expired.'],
  INVALID_RESERVATION_STATE: ['Lượt đặt chỗ không còn ở trạng thái phù hợp.', 'The booking is no longer in a suitable state.'],
  RESERVATION_NOT_FOUND: ['Không tìm thấy lượt đặt chỗ.', 'Booking not found.'],
  SEAT_NOT_FOUND: ['Không tìm thấy ghế.', 'Seat not found.'],
  AI_SERVICE_UNAVAILABLE: ['Dịch vụ AI đang không hoạt động.', 'The AI service is not available.'],
  MODEL_NOT_TRAINED: ['Mô hình dự báo chưa được huấn luyện.', 'The forecast model has not been trained yet.'],
  NOT_ENOUGH_DATA: ['Chưa đủ dữ liệu lịch sử để huấn luyện.', 'Not enough history to train on.'],
  VALIDATION_FAILED: ['Dữ liệu gửi lên không hợp lệ.', 'The submitted data is not valid.'],
  USER_NOT_FOUND: ['Không tìm thấy người dùng.', 'User not found.'],
  FACE_VERIFICATION_REQUIRED: ['Cần xác thực khuôn mặt trước khi đặt ghế.', 'Face verification is needed before booking.'],
  FACE_NOT_ENROLLED: ['Bạn chưa đăng ký khuôn mặt.', 'You have not enrolled your face.'],
  FACE_ALREADY_ENROLLED: ['Tài khoản đã đăng ký khuôn mặt. Liên hệ thủ thư nếu cần đăng ký lại.', 'This account already has an enrolled face. Contact a librarian to enrol again.'],
  FACE_NOT_MATCHED: ['Khuôn mặt không khớp với sinh viên đã đăng ký.', 'The face does not match the enrolled student.'],
  FACE_LIVENESS_FAILED: ['Chưa nhận ra động tác quay đầu. Hãy làm theo hướng dẫn chậm và rõ hơn.', 'The head turn was not recognised. Follow the steps more slowly and clearly.'],
  NO_FACE: ['Không thấy khuôn mặt. Hãy nhìn thẳng vào camera, đủ ánh sáng.', 'No face found. Look straight at the camera, with enough light.'],
  MULTIPLE_FACES: ['Có nhiều hơn một khuôn mặt trước camera.', 'There is more than one face in front of the camera.'],
  FACE_CHALLENGE_EXPIRED: ['Phiên xác thực đã hết hạn, hãy thử lại.', 'The verification session has expired, please try again.'],
  FACE_VERIFY_LOCKED: ['Xác thực sai quá nhiều lần. Vui lòng thử lại sau 10 phút.', 'Too many failed checks. Please try again in 10 minutes.'],
  FACE_SERVICE_UNAVAILABLE: ['Dịch vụ nhận dạng khuôn mặt đang không hoạt động.', 'The face recognition service is not available.'],
  CONSENT_REQUIRED: ['Bạn cần đồng ý cho phép xử lý dữ liệu khuôn mặt.', 'You need to agree to the processing of your face data.'],
  INVALID_IMAGE: ['Ảnh từ camera không hợp lệ, hãy thử lại.', 'The camera image is not valid, please try again.'],
  NETWORK_ERROR: ['Không kết nối được tới máy chủ.', 'Cannot reach the server.'],
  SIMULATOR_UNREACHABLE: ['Không kết nối được iot-simulator (cổng 8090).', 'Cannot reach iot-simulator (port 8090).'],
}

export function errorMessage(error) {
  if (!error) return ''
  if (error.code && MESSAGES[error.code]) return t(...MESSAGES[error.code])
  return error.detail || error.message || t('Đã có lỗi xảy ra.', 'Something went wrong.')
}
