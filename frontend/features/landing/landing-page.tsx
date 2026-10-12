'use client';

import Link from 'next/link';
import Image from 'next/image';
import { publicMediaUrl } from '@/config/public-media';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import ParticleHeading from './particle-heading';
import MagneticLink from './magnetic-link';
import ContactFooter from './contact-footer';
import HeroBackground from './hero-background';
import RolePanels from './role-panels';
import { AnimatedTestimonials } from './animated-testimonials';
import LandingPhoto, { problemPhotos } from './landing-photo';
import {
  TbArrowDown,
  TbArrowRight,
  TbArrowsSplit,
  TbClock,
  TbFileDescription,
  TbFiles,
  TbHistory,
  TbListDetails,
  TbMail,
  TbShieldCheck,
  TbX,
} from 'react-icons/tb';
import '@fontsource-variable/manrope';
import '@fontsource-variable/inter';
import './landing.css';
import './landing-shell.css';

const examples = [
  {
    name: 'Đề nghị mua sắm',
    short: 'Mua sắm',
    photo: 'purchaseOrder',
    description: 'Tập hợp nhu cầu, ngân sách và mục đích mua sắm trước khi chuyển đến trưởng bộ phận và phòng mua sắm.',
    people: ['Người đề nghị', 'Trưởng bộ phận', 'Phòng mua sắm'],
  },
  {
    name: 'Xin nghỉ phép',
    short: 'Nghỉ phép',
    photo: 'leaveRequest',
    description: 'Gửi thời gian nghỉ và lý do trong cùng một biểu mẫu. Yêu cầu chuyển đến quản lý trực tiếp và phòng Nhân sự.',
    people: ['Nhân viên', 'Quản lý trực tiếp', 'Phòng Nhân sự'],
  },
  {
    name: 'Đăng ký công tác',
    short: 'Công tác',
    photo: 'businessTrip',
    description: 'Thống nhất điểm đến, thời gian và mục đích chuyến đi. Theo dõi bước duyệt trước khi phòng Hành chính tiếp nhận.',
    people: ['Nhân viên', 'Trưởng bộ phận', 'Phòng Hành chính'],
  },
] as const;
const stages = [
  {
    title: 'Thiết kế biểu mẫu',
    text: 'Chọn trường thông tin, sắp xếp nội dung và đặt các trường bắt buộc. Mỗi nghiệp vụ có một biểu mẫu phù hợp.',
    screen: 'form-builder',
    windowLabel: 'biểu mẫu',
  },
  {
    title: 'Thiết lập đường phê duyệt',
    text: 'Nối các bước xử lý, chỉ định người phụ trách và điều kiện chuyển bước trước khi đưa vào sử dụng.',
    screen: 'workflow',
    windowLabel: 'quy trình',
  },
  {
    title: 'Vận hành và giám sát',
    text: 'Theo dõi trạng thái, thời hạn và lịch sử xử lý. Biết yêu cầu đang ở bước nào và ai đang phụ trách.',
    screen: 'dashboard',
    windowLabel: 'tổng quan',
  },
] as const;

function isWorkflowPinned(panel: HTMLElement | null) {
  return panel !== null && getComputedStyle(panel).position === 'sticky';
}

function Brand() {
  return (
    <span className="lp-brand">
      <svg className="lp-orva-mark" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect width="48" height="48" rx="13" fill="#173453" />
        <path
          d="M33 24c0 7-3.6 11-10 11s-10-4-10-11 3.6-11 10-11 10 4 10 11Z"
          stroke="white"
          strokeWidth="5"
        />
        <rect x="30" y="30" width="10" height="10" rx="3" fill="#75CCD3" />
      </svg>
      <span className="lp-brand-type">
        <strong>ORVA</strong>
        <small>APPROVAL WORKSPACE</small>
      </span>
    </span>
  );
}
function SectionTitle({ label, title, text }: { label: string; title: string; text?: string }) {
  return (
    <div className="lp-section-title">
      <span className="lp-eyebrow">{label}</span>
      <h2
        className="lp-scroll-words"
        data-scroll-words
        style={{ '--word-count': title.split(' ').length } as CSSProperties}
      >
        {title.split(' ').map((word, i) => (
          <span key={i} style={{ '--word-i': i } as CSSProperties}>
            {word}{' '}
          </span>
        ))}
      </h2>
      {text && <p>{text}</p>}
    </div>
  );
}

const systemScreens = {
  dashboard: { file: 'dashboard', width: 1585, alt: 'Giao diện tổng quan công việc ORVA với số liệu minh họa' },
  'form-builder': { file: 'formBuilder', width: 1600, alt: 'Trình thiết kế biểu mẫu thực tế của ORVA' },
  workflow: { file: 'workflow', width: 1600, alt: 'Màn hình cấu hình quy trình phê duyệt thực tế của ORVA' },
} as const;

function SystemScreenshot({ screen, hero = false }: { screen: keyof typeof systemScreens; hero?: boolean }) {
  const shot = systemScreens[screen];
  return (
    <a
      className={`lp-system-shot-link${hero ? ' is-hero' : ''}`}
      href={publicMediaUrl(shot.file)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={'Xem ảnh đầy đủ: ' + shot.alt}
    >
      <Image
        className="lp-system-shot"
        src={publicMediaUrl(shot.file)}
        alt={shot.alt}
        width={shot.width}
        height={1000}
        sizes={
          hero
            ? '(max-width: 760px) 92vw, (max-width: 1440px) 86vw, 1240px'
            : '(max-width: 760px) 92vw, 800px'
        }
        loading={hero ? 'eager' : 'lazy'}
        decoding="async"
      />
    </a>
  );
}

export default function LandingPage() {
  const [activeCase, setActiveCase] = useState(0),
    [activeStage, setActiveStage] = useState(0);
  const currentStage = stages[activeStage];
  const [headerVisible, setHeaderVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    hero = useRef<HTMLElement>(null),
    heroPanel = useRef<HTMLDivElement>(null),
    steps = useRef<HTMLElement>(null),
    workflowPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let previousScroll = window.scrollY;
    const update = () => {
      frame = 0;
      const currentScroll = window.scrollY;
      if (currentScroll <= 220) setHeaderVisible(false);
      else if (Math.abs(currentScroll - previousScroll) > 3)
        setHeaderVisible(currentScroll < previousScroll);
      previousScroll = currentScroll;
      root.current?.querySelectorAll<HTMLElement>('[data-scroll-words]').forEach((el) => {
        const top = el.getBoundingClientRect().top;
        const p = reduced.matches
          ? 1
          : Math.min(
              1,
              Math.max(0, (window.innerHeight * 0.9 - top) / (window.innerHeight * 0.36)),
            );
        el.style.setProperty('--reveal', String(p));
      });
      const panel = heroPanel.current?.getBoundingClientRect();
      if (panel && heroPanel.current) {
        const p = reduced.matches
          ? 1
          : Math.min(
              1,
              Math.max(0, (window.innerHeight * 0.8 - panel.top) / (window.innerHeight * 0.65)),
            );
        heroPanel.current.style.setProperty('--unfold', String(p));
      }
      const section = steps.current;
      if (section && isWorkflowPinned(workflowPanel.current)) {
        const { top, height } = section.getBoundingClientRect();
        const distance = height - window.innerHeight;
        if (distance > 0) {
          const progress = Math.min(1, Math.max(0, -top / distance));
          section.style.setProperty('--progress', String(progress));
          setActiveStage(Math.min(stages.length - 1, Math.floor(progress * stages.length)));
        }
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    reduced.addEventListener('change', schedule);
    update();
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('lp-visible');
            observer.unobserve(entry.target);
          }
        }),
      { threshold: 0.12 },
    );
    root.current?.querySelectorAll('[data-reveal]').forEach((el) => observer.observe(el));
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      reduced.removeEventListener('change', schedule);
    };
  }, []);
  function selectStage(index: number) {
    const el = steps.current;
    if (!el) return;
    if (!isWorkflowPinned(workflowPanel.current)) {
      el.style.setProperty('--progress', String(index / (stages.length - 1)));
      setActiveStage(index);
      return;
    }
    window.scrollTo({
      top:
        window.scrollY +
        el.getBoundingClientRect().top +
        (el.offsetHeight - window.innerHeight) * ((index + 0.35) / stages.length),
      behavior: 'smooth',
    });
  }
  return (
    <div
      className="lp"
      ref={root}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link =
          event.target instanceof Element
            ? event.target.closest<HTMLAnchorElement>('a[href^="#"]')
            : null;
        if (!link) return;
        const hash = link.getAttribute('href');
        const target = hash ? document.getElementById(hash.slice(1)) : null;
        if (!target) return;
        event.preventDefault();
        history.pushState(null, '', hash);
        target.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
          block: 'start',
        });
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }}
    >
      <a className="lp-skip" href="#san-pham">
        Đến nội dung chính
      </a>
      <div
        className={`lp-return-header ${headerVisible ? 'is-visible' : ''}`}
        inert={!headerVisible}
        aria-hidden={!headerVisible}
      >
        <div className="lp-wrap lp-return-inner">
          <Link href="/" aria-label="ORVA — Trang chủ">
            <Brand />
          </Link>
          <nav aria-label="Điều hướng khi cuộn">
            <a href="#san-pham">Sản phẩm</a>
            <a href="#cach-hoat-dong">Quy trình</a>
            <a href="#tinh-huong">Ứng dụng</a>
            <a href="#vai-tro">Vai trò</a>
            <a href="#ho-tro">Hỗ trợ</a>
          </nav>
          <div className="lp-nav-actions">
            <MagneticLink href="/login">Đăng nhập</MagneticLink>
          </div>
        </div>
      </div>
      <section
        className="lp-hero"
        ref={hero}
        onPointerMove={(e) => {
          if (!heroPanel.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
          const r = e.currentTarget.getBoundingClientRect();
          heroPanel.current.style.setProperty(
            '--mx',
            `${((e.clientX - r.left - r.width / 2) / r.width) * 8}px`,
          );
          heroPanel.current.style.setProperty(
            '--my',
            `${((e.clientY - r.top - r.height / 2) / r.height) * 6}px`,
          );
        }}
        onPointerLeave={() => {
          heroPanel.current?.style.setProperty('--mx', '0px');
          heroPanel.current?.style.setProperty('--my', '0px');
        }}
      >
        <HeroBackground />
        <header className="lp-nav lp-wrap">
          <Link href="/" aria-label="ORVA — Trang chủ">
            <Brand />
          </Link>
          <nav aria-label="Điều hướng chính">
            <a href="#san-pham">Sản phẩm</a>
            <a href="#cach-hoat-dong">Quy trình</a>
            <a href="#tinh-huong">Ứng dụng</a>
            <a href="#vai-tro">Vai trò</a>
            <a href="#ho-tro">Hỗ trợ</a>
          </nav>
          <div className="lp-nav-actions">
            <MagneticLink href="/login">Đăng nhập</MagneticLink>
          </div>
        </header>
        <div className="lp-hero-copy lp-wrap">
          <span className="lp-hero-label">
            <TbArrowsSplit /> Nền tảng vận hành yêu cầu nội bộ
          </span>
          <ParticleHeading />
          <p>
            Tạo biểu mẫu, thiết lập luồng phê duyệt và theo dõi
            <br />
            yêu cầu nội bộ trên cùng một nền tảng.
          </p>
          <div className="lp-hero-actions">
            <MagneticLink href="/login">Đăng nhập hệ thống</MagneticLink>
            <a href="#cach-hoat-dong" className="lp-button lp-hero-secondary">
              Xem quy trình <TbArrowDown />
            </a>
          </div>
        </div>
        <div className="lp-hero-product lp-wrap" ref={heroPanel}>
          <SystemScreenshot screen="dashboard" hero />
        </div>
      </section>
      <main id="san-pham">
        <section className="lp-problems lp-section lp-surface" data-reveal>
          <div className="lp-wrap">
            <div className="lp-split-heading">
              <SectionTitle
                label="TỪ CÔNG VIỆC HẰNG NGÀY"
                title="Khi công việc đi qua quá nhiều nơi"
              />
              <p>
                Một biểu mẫu trong thư mục chung, một lời duyệt qua tin nhắn. Đến lúc cần, lại không
                biết tìm ở đâu.
              </p>
            </div>
            <div className="lp-problem-grid">
              {[
                {
                  icon: TbFiles,
                  title: 'Biểu mẫu phân tán',
                  text: 'Nhiều bản sao, nhiều nơi lưu. Người gửi khó biết đâu là biểu mẫu cần dùng.',
                  visual: (
                    <div className="lp-scattered">
                      <span>
                        <TbFileDescription /> Mua_sam_v2
                      </span>
                      <span>
                        <TbFileDescription /> Mua_sam_moi
                      </span>
                      <span>
                        <TbFileDescription /> Ban_cuoi?
                      </span>
                    </div>
                  ),
                },
                {
                  icon: TbClock,
                  title: 'Không rõ đang chờ ai',
                  text: 'Yêu cầu đã gửi nhưng người phụ trách và bước xử lý tiếp theo chưa rõ ràng.',
                  visual: (
                    <div className="lp-waiting">
                      <span className="lp-mini-avatar">MA</span>
                      <i />
                      <span className="lp-question">?</span>
                      <i />
                      <span className="lp-mini-avatar">HT</span>
                    </div>
                  ),
                },
                {
                  icon: TbHistory,
                  title: 'Khó xem lại quyết định',
                  text: 'Ý kiến nằm trong email, tin nhắn và bảng tính. Lịch sử xử lý dễ bị đứt đoạn.',
                  visual: (
                    <div className="lp-history-fragments">
                      <span>
                        <TbMail /> Email
                      </span>
                      <span>
                        <TbListDetails /> Bảng tính
                      </span>
                      <span>
                        <TbX /> Thiếu lịch sử
                      </span>
                    </div>
                  ),
                },
              ].map((item, index) => (
                <article className="lp-problem-card" key={item.title}>
                  <div className="lp-problem-visual" aria-hidden="true">
                    <LandingPhoto
                      file={problemPhotos[index]}
                      alt={item.title}
                      fallback={item.visual}
                      position={index === 1 ? '65% center' : 'center'}
                    />
                  </div>
                  <div className="lp-card-copy">
                    <item.icon />
                    <h3>{item.title}</h3>
                    <p>{item.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section id="cach-hoat-dong" className="lp-how lp-surface" ref={steps}>
          <div className="lp-how-sticky lp-wrap" ref={workflowPanel}>
            <SectionTitle
              label="MỘT LUỒNG LÀM VIỆC XUYÊN SUỐT"
              title="Từ yêu cầu đến kết quả trong một luồng rõ ràng"
            />
            <div className="lp-how-layout">
              <div className="lp-stage-list">
                <div className="lp-stage-line" aria-hidden="true">
                  <i />
                </div>
                {stages.map((stage, i) => (
                  <button
                    className={`lp-stage ${activeStage === i ? 'active' : ''}`}
                    key={stage.title}
                    onClick={() => selectStage(i)}
                    aria-pressed={activeStage === i}
                  >
                    <span className="lp-stage-number">0{i + 1}</span>
                    <span>
                      <h3>{stage.title}</h3>
                      <p>{stage.text}</p>
                    </span>
                    <TbArrowRight />
                  </button>
                ))}
                <span className="lp-scroll-hint">
                  <TbArrowDown /> Cuộn để khám phá từng bước
                </span>
              </div>
              <div className="lp-stage-preview">
                <div className="lp-window-bar">
                  <div>
                    <i />
                    <i />
                    <i />
                  </div>
                  <span>orva / {currentStage.windowLabel}</span>
                  <TbShieldCheck />
                </div>
                <div className="lp-stage-content" key={activeStage}>
                  <SystemScreenshot screen={currentStage.screen} />
                </div>
                <span className="lp-preview-label">
                  <span />
                  Ảnh chụp từ hệ thống · {currentStage.title}
                </span>
              </div>
            </div>
          </div>
        </section>
        <section id="tinh-huong" className="lp-section lp-usecases lp-surface" data-reveal>
          <div className="lp-wrap">
            <SectionTitle
              label="LINH HOẠT THEO NGHIỆP VỤ"
              title="Một nền tảng, nhiều quy trình nội bộ"
              text="Từ việc mua một thiết bị đến đăng ký một chuyến công tác."
            />
            <AnimatedTestimonials
              active={activeCase}
              onChange={setActiveCase}
              testimonials={examples.map((item) => ({
                name: item.name,
                designation: item.short + ' / ORVA',
                quote: item.description,
                visual: (
                  <LandingPhoto
                    file={item.photo}
                    alt={item.name}
                    fallback={<SystemScreenshot screen="form-builder" />}
                  />
                ),
                details: (
                  <div className="lp-example-route">
                    <TbArrowsSplit />
                    {item.people.map((person, i) => (
                      <span key={person}>
                        {person}
                        {i < item.people.length - 1 && <TbArrowRight />}
                      </span>
                    ))}
                  </div>
                ),
              }))}
            />
          </div>
        </section>
        <section id="vai-tro" className="lp-section lp-roles lp-surface">
          <div className="lp-wrap">
            <SectionTitle
              label="VAI TRÒ TRONG HỆ THỐNG"
              title="Mỗi vai trò, một phần việc rõ ràng"
              text="Từ người gửi đến người duyệt, cùng phối hợp trên một luồng yêu cầu."
            />
            <RolePanels />
          </div>
        </section>
      </main>
      <ContactFooter />
    </div>
  );
}
