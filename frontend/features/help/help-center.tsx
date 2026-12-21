'use client';

import { useState } from 'react';
import { normalizeSearchText } from '@/lib/format/search-text';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { TbArrowRight, TbBuilding, TbChevronDown, TbMail, TbTools } from 'react-icons/tb';
import { publicMediaUrl } from '@/config/public-media';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { guideGroups, type GuideIllustration } from './guides';
import './help-center.css';

function HelpIllustration({ asset, ...image }: GuideIllustration) {
  const src = publicMediaUrl(asset);

  return (
    <a
      className="help-illustration"
      href={src}
      target="_blank"
      rel="noopener"
      aria-label={`Mở ảnh ở tab mới. ${image.alt}`}
    >
      <Image
        {...image}
        src={src}
        sizes="(max-width: 800px) 90vw, 720px"
      />
    </a>
  );
}

export function HelpCenter({ itEmail, operationsEmail, projectContacts }: {
  itEmail?: string;
  operationsEmail?: string;
  projectContacts: { name: string; email: string }[];
}) {
  const { actor } = useSession();
  const [search,setSearch]=useState('');
  const topic = useSearchParams().get('topic')?.replace(/^\//, '').replaceAll('/', '-');
  const query=normalizeSearchText(search.trim());
  const availableGroups = guideGroups.map(({ title, guides }) => ({
    title,
    guides: guides.filter((guide) => (!guide.permission || (guide.organizationOnly ? actor.permissions[guide.permission]?.includes('ORGANIZATION') : can(actor, guide.permission))) &&
      normalizeSearchText([guide.title,guide.description,...guide.steps].join(' ')).includes(query)),
  })).filter(({ guides }) => guides.length > 0);
  const useProjectEmail = (!itEmail || !operationsEmail) && projectContacts.length > 0;
  const contacts = [
    { title: 'Bộ phận IT', icon: TbTools, description: 'Không đăng nhập được, lỗi tài khoản hoặc lỗi kỹ thuật khi sử dụng Apro.', email: itEmail },
    { title: 'Bộ phận Vận hành', icon: TbBuilding, description: 'Chọn biểu mẫu, hỏi về quy trình phê duyệt hoặc xử lý hồ sơ bị trả lại.', email: operationsEmail },
  ];

  return (
    <div className="help-center">
        <section aria-labelledby="help-guides-title" className="help-section">
          <h2 id="help-guides-title" className="sr-only">Hướng dẫn nhanh</h2>
          <label className="field-label"><span className="sr-only">Tìm hướng dẫn</span>
            <input type="search" value={search} onChange={e=>setSearch(e.target.value)} style={{borderRadius: 999}} placeholder="Tìm cách tạo mẫu, phân quyền, ủy quyền…"/>
          </label>
          <nav aria-label="Nhóm hướng dẫn" className="row-actions" style={{flexWrap:'wrap'}}>
            {availableGroups.map((group,i)=><a className="button small-button" key={group.title} href={'#help-group-'+i}>{group.title}</a>)}
          </nav>
          {!availableGroups.length && <p role="status">Chưa tìm thấy hướng dẫn. Thử từ khóa khác.</p>}
          {availableGroups.map((group,index) => (
            <div className="help-guide-group" id={"help-group-"+index} key={group.title}>
              <h3>{group.title}</h3>
              <div className="help-guide-list">
                {group.guides.map((guide) => {
                  const id = guide.id ?? guide.href.slice(1).replaceAll('/', '-');
                  return (
                    <details className="help-guide cloud-surface" id={'guide-' + id} open={topic === id || undefined} key={id}>
                      <summary>
                        <span className="help-icon"><guide.icon size={20} aria-hidden="true" /></span>
                        <span><strong>{guide.title}</strong><span className="help-guide-description">{guide.description}</span></span>
                        <TbChevronDown className="help-chevron" size={18} aria-hidden="true" />
                      </summary>
                      <div className="help-guide-body">
                        {['/requests', '/requests/new', '/forms', '/inbox'].includes(guide.href) &&
                          <p>Gõ tên đơn có dấu hoặc không dấu, ví dụ “nghi phep” để tìm ĐƠN XIN NGHỈ PHÉP.</p>}
                        <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
                        {guide.illustration && <HelpIllustration {...guide.illustration} />}
                        <Link href={guide.href} className="help-action">{guide.action} <TbArrowRight size={16} aria-hidden="true" /></Link>
                      </div>
                    </details>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <section aria-labelledby="help-contacts-title" className="help-section">
          <h2 id="help-contacts-title"><TbMail size={20} aria-hidden="true" /> Liên hệ nội bộ</h2>
          <div className="help-contact-list">
            {contacts.map((contact) => (
              <article className="help-contact cloud-surface" key={contact.title}>
                <span className="help-icon"><contact.icon size={20} aria-hidden="true" /></span>
                <div>
                  <h3>{contact.title}</h3>
                  <p>{contact.description}</p>
                  {contact.email ? (
                    <a className="help-action" href={`mailto:${contact.email}`}>{contact.email}</a>
                  ) : !useProjectEmail ? (
                    <p className="help-contact-channel">Qua đầu mối hỗ trợ của đơn vị.</p>
                  ) : null}
                </div>
              </article>
            ))}
            {useProjectEmail && (
              <article className="help-contact cloud-surface">
                <span className="help-icon"><TbMail size={20} aria-hidden="true" /></span>
                <div>
                  <details><summary>Email nhóm dự án</summary>
                  <ul className="help-project-contacts">
                    {projectContacts.map(({ name, email }) => (
                      <li key={email}><a className="help-action" href={`mailto:${email}`}>{name}<span>{email}</span></a></li>
                    ))}
                  </ul></details>
                </div>
              </article>
            )}
          </div>
          <p className="help-note">Khi gửi hỗ trợ, hãy kèm tên đơn và ngày gửi (nếu có), thao tác đang thực hiện và thông báo lỗi.</p>
        </section>
    </div>
  );
}
