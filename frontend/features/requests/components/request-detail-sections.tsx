'use client';

import { useSearchParams } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { TbFileDescription, TbGitBranch, TbVersions, TbMessages, TbHistory } from 'react-icons/tb';

type DetailSection = { id: string; label: string; content: ReactNode; printable?: boolean };

const sectionIcons: Record<string, IconType> = {
  document: TbFileDescription,
  progress: TbGitBranch,
  submissions: TbVersions,
  comments: TbMessages,
  collaboration: TbFileDescription,
  activity: TbHistory,
};

export function RequestDetailSections({ sections }: { sections: DetailSection[] }) {
  const tab = useSearchParams().get('tab');
  const selected = sections.find(section=>section.id===tab)?.id ?? 'document';
  function setSelected(id:string){
    const url=new URL(window.location.href);
    if(id==='document') url.searchParams.delete('tab');
    else url.searchParams.set('tab',id);
    window.history.replaceState(null,'',url);
  }
  const prefix = useId();
  return (
    <div className="request-detail-content">
      <div
        className="request-detail-tabs cloud-surface no-print"
        role="tablist"
        aria-label="Nội dung yêu cầu"
      >
        {sections.map((section, index) => {
          const Icon = sectionIcons[section.id] ?? TbFileDescription;
          return (
            <button
              key={section.id}
              id={`${prefix}-tab-${section.id}`}
              type="button"
              role="tab"
              aria-selected={selected === section.id}
              aria-controls={`${prefix}-panel-${section.id}`}
              tabIndex={selected === section.id ? 0 : -1}
              onClick={() => setSelected(section.id)}
              onKeyDown={(event) => {
                let next = index;
                if (event.key === 'ArrowRight') next = (index + 1) % sections.length;
                else if (event.key === 'ArrowLeft')
                  next = (index - 1 + sections.length) % sections.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = sections.length - 1;
                else return;
                event.preventDefault();
                setSelected(sections[next].id);
                document.getElementById(`${prefix}-tab-${sections[next].id}`)?.focus();
              }}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{section.label}</span>
            </button>
          );
        })}
      </div>
      {sections.map((section) => (
        <div
          key={section.id}
          id={`${prefix}-panel-${section.id}`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-${section.id}`}
          tabIndex={0}
          hidden={selected !== section.id}
          className={
            section.printable ? 'request-detail-document' : 'request-detail-section no-print'
          }
        >
          {section.id !== 'comments' || selected === 'comments' ? section.content : null}
        </div>
      ))}
    </div>
  );
}
