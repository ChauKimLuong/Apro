import type { IconType } from 'react-icons';
import type { PublicScreenshot } from '@/config/public-media';
import {
  TbBell, TbBuilding, TbClipboardCheck, TbFilePlus, TbFiles, TbHistory,
  TbLayoutDashboard, TbSettings, TbShieldCheck, TbSitemap, TbStack, TbStopwatch,
  TbUserCheck, TbUsers,
} from 'react-icons/tb';

export type GuideIllustration = { asset: PublicScreenshot; alt: string; width: number; height: number };

type Guide = {
  id?: string;
  title: string;
  icon: IconType;
  description: string;
  steps: string[];
  href: string;
  action: string;
  permission?: string;
  organizationOnly?: boolean;
  illustration?: GuideIllustration;
};

export const guideGroups: { title: string; guides: Guide[] }[] = [
  {
    title: 'Sử dụng hằng ngày',
    guides: [
      {
        title: 'Tạo và gửi yêu cầu', icon: TbFilePlus,
        description: 'Tìm biểu mẫu, điền hồ sơ và gửi phê duyệt.',
        steps: [
          'Mở Tạo yêu cầu. Tìm theo tên đơn rồi chọn mẫu phù hợp trong Biểu mẫu sẵn dùng.',
          'Điền các trường có dấu *. Nếu mẫu yêu cầu minh chứng, đính kèm tài liệu ở trường tương ứng.',
          'Chọn Xem trước A4 để kiểm tra nội dung trên bản in trước khi gửi.',
          'Lưu bản nháp nếu cần làm tiếp. Khi hồ sơ đã đủ, chọn gửi phê duyệt và xác nhận.',
          'Theo dõi hồ sơ vừa gửi trong Yêu cầu của tôi.',
        ],
        href: '/requests/new', action: 'Mở trang tạo yêu cầu', permission: 'REQUEST_CREATE',
        illustration: { asset: 'chooseTemplate', alt: 'Màn hình Tạo yêu cầu với ô tìm kiếm và danh sách biểu mẫu', width: 1236, height: 660 },
      },
      {
        title: 'Theo dõi và bổ sung yêu cầu', icon: TbFiles,
        description: 'Xem hồ sơ đang ở bước nào và xử lý khi được yêu cầu bổ sung.',
        steps: [
          'Vào Yêu cầu của tôi. Dùng tên đơn để tìm yêu cầu cần xem.',
          'Mở hồ sơ và chọn tab Tiến trình duyệt. Kiểm tra bước đang chờ, người xử lý và mục Vòng gửi để xem lại các vòng trước.',
          'Khi hồ sơ bị trả lại, đọc góp ý rồi chọn Bổ sung và gửi lại.',
          'Sửa các mục được góp ý, kiểm tra tài liệu đính kèm rồi gửi lại để tiếp tục phê duyệt.',
        ],
        href: '/requests', action: 'Mở yêu cầu của tôi',
        illustration: { asset: 'trackRequest', alt: 'Tab Tiến trình duyệt hiển thị vòng gửi, người đang xử lý và trạng thái từng bước', width: 1320, height: 874 },
      },
      {
        title: 'Xem tổng quan công việc', icon: TbLayoutDashboard,
        description: 'Xác định việc cần xử lý khi bắt đầu một phiên làm việc.',
        steps: [
          'Mở Tổng quan và xem số liệu về yêu cầu, tiến độ và các công việc đang xử lý.',
          'Dùng lối tắt Tạo yêu cầu hoặc mở danh sách công việc phù hợp với quyền của bạn.',
        ],
        href: '/dashboard', action: 'Mở tổng quan',
      },
      {
        title: 'Xem và xử lý thông báo', icon: TbBell,
        description: 'Mở hồ sơ hoặc biểu mẫu được nhắc tới trong thông báo.',
        steps: [
          'Bấm biểu tượng chuông trên top bar để xem thông báo mới.',
          'Mở thông báo cần xử lý để đi đến nội dung liên quan, hoặc mở trang Thông báo để xem danh sách.',
          'Chọn Tùy chọn thông báo nổi để chọn loại sự kiện và bật thông báo trên máy tính. Lưu tùy chọn sau khi cấp quyền cho trình duyệt.',
          'Dùng bộ lọc trạng thái đọc để tìm lại các thông báo cần xem.',
        ],
        href: '/notifications', action: 'Mở thông báo',
      },
      {
        title: 'Quản lý tài khoản và giao diện', icon: TbSettings,
        description: 'Kiểm tra hồ sơ, chuyển phân công hoặc đổi mật khẩu.',
        steps: [
          'Mở menu tài khoản. Chọn Hồ sơ cá nhân để kiểm tra thông tin và phân công hiện tại.',
          'Chọn Đổi ảnh, tải ảnh lên rồi kéo để căn giữa. Dùng Đặt lại để căn lại hoặc Lưu ảnh để xác nhận.',
          'Trong Cài đặt tài khoản, mở Phiên đăng nhập để đăng xuất các thiết bị khác.',
          'Trong Hồ sơ cá nhân, chọn vị trí tại mục Chuyển phân công làm việc rồi bấm Chuyển phân công.',
          'Mở Cài đặt tài khoản. Dùng Giao diện để đổi chế độ hiển thị hoặc Bảo mật để đổi mật khẩu.',
        ],
        href: '/settings', action: 'Mở cài đặt tài khoản',
      },
    ],
  },
  {
    title: 'Phê duyệt và biểu mẫu',
    guides: [
      {
        title: 'Xử lý yêu cầu chờ duyệt', icon: TbClipboardCheck,
        description: 'Xem hồ sơ được giao và ghi lại quyết định của bạn.',
        steps: [
          'Mở Hộp phê duyệt và chọn yêu cầu được giao.',
          'Đối chiếu nội dung, tài liệu đính kèm và lịch sử trước khi quyết định.',
          'Trong phần Thông tin yêu cầu, chọn thao tác phù hợp. Khi chọn Trả để bổ sung, điền Nhận xét và bấm Xác nhận trả bổ sung.',
          'Xác nhận quyết định rồi kiểm tra lại trạng thái và lịch sử xử lý.',
        ],
        href: '/inbox', action: 'Mở hộp phê duyệt', permission: 'INBOX_VIEW',
        illustration: { asset: 'approveRequest', alt: 'Hộp thoại Trả đơn để bổ sung với ô Nhận xét bắt buộc và nút Xác nhận trả bổ sung', width: 530, height: 433 },
      },
      {
        title: 'Ủy quyền phê duyệt', icon: TbUserCheck,
        description: 'Bố trí người xử lý thay trong thời gian vắng mặt.',
        steps: [
          'Mở Ủy quyền phê duyệt và chọn Tạo lịch ủy quyền.',
          'Chọn người nhận ủy quyền, đặt thời điểm bắt đầu và kết thúc rồi kiểm tra lại thông tin.',
          'Lưu lịch. Đơn mới được chuyển khi mở bước duyệt. Đơn đang chờ được kiểm tra mỗi phút. Thu hồi lịch chỉ dừng các lần chuyển sau.',
        ],
        href: '/delegations', action: 'Mở ủy quyền phê duyệt', permission: 'TASK_DELEGATE',
      },
      {
        title: 'Tìm và thẩm định biểu mẫu', icon: TbStack,
        description: 'Kiểm tra bản in, lịch sử và xử lý mẫu được giao thẩm định.',
        steps: [
          'Trong Thư viện biểu mẫu, tìm theo tên đơn và lọc theo trạng thái.',
          'Chọn Xem mẫu để kiểm tra Bản in A4. Mở Lịch sử khi cần đối chiếu các lần thay đổi.',
          'Nếu được giao thẩm định, chọn Thẩm định mẫu. Kiểm tra Người duyệt yêu cầu và nhập nhận xét ở bảng bên.',
          'Chọn Duyệt và lưu mẫu hoặc Trả để bổ sung. Khi trả mẫu, ghi rõ phần cần chỉnh sửa.',
        ],
        href: '/forms', action: 'Mở thư viện biểu mẫu', permission: 'FORM_VIEW',
        illustration: { asset: 'reviewTemplate', alt: 'Cửa sổ thẩm định Apro với bản in A4, phần chọn người duyệt, ô nhận xét và hai nút quyết định', width: 1240, height: 920 },
      },
      {
        title: 'Thiết kế biểu mẫu và bản in A4', icon: TbFilePlus,
        description: 'Tạo trường nhập, kiểm tra bản in và chuẩn bị gửi thẩm định.',
        steps: [
          'Mở Tạo mẫu đơn mới. Nhập tên và mô tả. Tên đơn tự chuyển sang chữ hoa, mã mẫu được tạo tự động.',
          'Trong Thiết kế biểu mẫu, thêm các trường cần thu thập. Đặt trường bắt buộc và kiểm tra thứ tự hiển thị.',
          'Mở tab Thiết lập A4 để chọn bố cục và kiểm tra nội dung trên giấy.',
          'Chọn Xem trước để điền thử và kiểm tra bản in. Chọn Lưu nháp, sau đó mở thư viện để gửi thẩm định hoặc ban hành. Thiết lập quy trình để nhận đơn.',
        ],
        href: '/forms/new', action: 'Mở trình thiết kế biểu mẫu', permission: 'FORM_CREATE',
        illustration: { asset: 'printWorkspace', alt: 'Tab Bản in A4 với các lựa chọn bố cục bên trái và bản in thử bên phải', width: 1600, height: 1000 },
      },
    ],
  },
  {
    title: 'Quản trị và vận hành',
    guides: [
      {
        title: 'Token và hạn mức AI', icon: TbSettings,
        description: 'Theo dõi lượt gọi AI và lượng token theo thời gian.',
        steps: [
          'Chọn khoảng thời gian để xem lượt gọi, token và chi phí ghi nhận.',
          'Trong Cấu hình, nhập đơn giá đầu vào và đầu ra theo USD trên một triệu token. Chi phí được ghi theo đơn giá tại thời điểm gọi AI.',
          'Trong Hạn mức riêng, bấm Thêm hạn mức, chọn Nhân viên hoặc Vai trò rồi tìm và chọn đối tượng. Chỉnh số lượt, token hoặc ngày hết hạn, sau đó bấm Lưu hạn mức trong cửa sổ chỉnh sửa.',
          'Trong Nhật ký, tìm theo tên, mã nhân viên, đơn vị hoặc model. Kết hợp bộ lọc tác vụ và trạng thái để thu hẹp kết quả.',
        ],
        href: '/ai-admin', action: 'Mở quản lý AI', permission: 'AI_MANAGE',
      },
      {
        title: 'Thống kê sử dụng biểu mẫu', icon: TbLayoutDashboard,
        description: 'So sánh số lượt gửi, người sử dụng và tra cứu hồ sơ đã gửi.',
        steps: [
          'Chọn khoảng thời gian và đơn vị trên thanh phạm vi báo cáo.',
          'Lọc theo tên biểu mẫu rồi xuất kết quả cần xem.',
          'Nếu được cấp quyền tra cứu, bấm Tra cứu yêu cầu trên thanh phạm vi báo cáo hoặc bấm số lượt gửi để đối chiếu hồ sơ.',
        ],
        href: '/form-stats', action: 'Mở thống kê biểu mẫu', permission: 'FORM_STATS_VIEW',
      },
      {
        id: 'workplace-settings',
        title: 'Lịch làm việc và lưu trữ tệp', icon: TbSettings,
        description: 'Cấu hình giờ làm việc, ngày ngoại lệ và rà soát dung lượng tệp.',
        steps: [
          'Trong Cơ cấu tổ chức, chọn tab Lịch làm việc để thiết lập khung giờ, quy tắc SLA và ngày nghỉ lễ / làm bù.',
          'Chọn tab Lưu trữ tệp để đặt hạn mức theo đơn vị, thời gian rà soát tệp và theo dõi dung lượng sử dụng.',
        ],
        href: '/organization', action: 'Mở cơ cấu tổ chức', permission: 'ORGANIZATION_MANAGE', organizationOnly: true,
      },
      {
        title: 'Thiết lập quy trình phê duyệt', icon: TbSitemap,
        description: 'Kiểm tra các bước, mô phỏng và ban hành phiên bản quy trình.',
        steps: [
          'Mở Quy trình phê duyệt và chọn quy trình gắn với biểu mẫu cần kiểm tra.',
          'Nếu có quyền chỉnh sửa, mở Danh sách bước để đặt tên bước, chọn người hoặc nhóm duyệt và cách kết hợp quyết định. Đặt thời hạn khi cần theo dõi.',
          'Lưu nháp rồi dùng Mô phỏng để kiểm tra tuyến xử lý theo người gửi và điều kiện mẫu.',
          'Nếu có quyền ban hành, kiểm tra lại phiên bản rồi ban hành. Hồ sơ đã gửi tiếp tục dùng phiên bản đã chốt.',
        ],
        href: '/workflows', action: 'Mở quy trình phê duyệt', permission: 'WORKFLOW_VIEW',
        illustration: { asset: 'configureWorkflow', alt: 'Chế độ Danh sách bước của trình sửa quy trình với cấu hình người duyệt ở bên trái và kiểm tra cấu hình, ban hành ở bên phải', width: 1600, height: 1000 },
      },
      {
        title: 'Kiểm tra thời hạn và điểm chậm', icon: TbStopwatch,
        description: 'Dùng báo cáo để xác định quy trình hoặc bước cần xem lại.',
        steps: [
          'Mở Thời hạn & điểm chậm và chọn khoảng thời gian cần xem.',
          'Đọc các chỉ số thời hạn và bảng chi tiết để xác định bước thường chậm.',
          'Mở hồ sơ liên quan nếu cần đối chiếu tiến trình và người đang xử lý.',
        ],
        href: '/metrics', action: 'Mở báo cáo thời hạn', permission: 'METRICS_VIEW',
      },
      {
        title: 'Tra cứu cơ cấu và phân công', icon: TbBuilding,
        description: 'Kiểm tra đơn vị, chức danh và hồ sơ nhân sự.',
        steps: [
          'Mở Sơ đồ tổ chức và chọn một đơn vị để xem người phụ trách và nhân sự. Bấm dấu cộng hoặc trừ để mở hoặc thu gọn nhánh.',
          'Trong Nhân sự và phân công, chọn Excel để xuất danh sách. Nếu có quyền nhập, tải mẫu rồi chọn tệp .xlsx để xem trước tối đa 100 dòng.',
          'Trong Cơ cấu tổ chức, kiểm tra đơn vị và chức danh liên quan đến quy trình.',
          'Nếu được cấp quyền Nhân sự & phân công, tìm nhân sự và mở hồ sơ để đối chiếu các phân công.',
          'Khi được phép thay đổi, kiểm tra lại đơn vị, chức danh và phân công trước khi lưu.',
        ],
        href: '/organization', action: 'Mở cơ cấu tổ chức', permission: 'ORGANIZATION_VIEW',
      },
      {
        title: 'Quản lý nhân sự và quyền', icon: TbUsers,
        description: 'Xác định đúng phân công trước khi điều chỉnh quyền.',
        steps: [
          'Mở Nhân sự & phân công. Tìm người cần kiểm tra và mở hồ sơ nhân sự.',
          'Đối chiếu đơn vị, chức danh và phân công đang được sử dụng.',
          'Nếu được cấp quyền Vai trò & quyền, mở trang đó, chọn đúng phân công rồi kiểm tra vai trò và phạm vi được cấp.',
        ],
        href: '/people', action: 'Mở nhân sự & phân công', permission: 'USER_VIEW',
      },
      {
        title: 'Cấp và kiểm tra vai trò', icon: TbShieldCheck,
        description: 'Kiểm tra vai trò hiện có hoặc cấp quyền đúng phạm vi.',
        steps: [
          'Mở Vai trò & quyền. Tìm người hoặc phân công cần kiểm tra.',
          'Khi cấp vai trò, chọn đúng phân công, vai trò và phạm vi áp dụng rồi xác nhận.',
          'Kiểm tra lại trong danh sách phân quyền sau khi lưu.',
        ],
        href: '/roles', action: 'Mở vai trò & quyền', permission: 'ROLE_ASSIGN',
      },
      {
        title: 'Tra cứu nhật ký hoạt động', icon: TbHistory,
        description: 'Đối chiếu ai đã thay đổi hồ sơ hoặc quy trình và vào lúc nào.',
        steps: [
          'Mở Nhật ký hoạt động. Xem tất cả sự kiện được phép hoặc tìm theo tên đơn, người thao tác và ngày.',
          'Thu hẹp kết quả bằng bộ lọc rồi kiểm tra thời điểm, thao tác và đối tượng liên quan.',
          'Đối chiếu với lịch sử trong hồ sơ khi cần làm rõ diễn biến xử lý.',
        ],
        href: '/audit', action: 'Mở nhật ký hoạt động', permission: 'AUDIT_LOG_VIEW',
      },
    ],
  },
];
