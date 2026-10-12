import { DocumentPreview } from '@/features/documents/components/document-preview';
import type { Template } from '../types';
import { Paper } from './paper';
import { TemplateHistory } from './template-history';

export default function TemplatePreview({ template, onClose }: { template: Template; onClose: () => void }) {
  return (
    <DocumentPreview
      title={template.name}
      onClose={onClose}
      views={[
        {
          id: 'paper',
          label: 'Bản in A4',
          printable: true,
          content: (
            <Paper
              name={template.name}
              code={template.code}
              description={template.description}
              fields={template.fields}
              values={{}}
              printConfig={template.print_config}
            />
          ),
        },
        {
          id: 'history',
          label: 'Lịch sử',
          content: <TemplateHistory template={template} />,
        },
      ]}
      footer={
        <div className="document-preview-actions">
          <button type="button" className="button" onClick={onClose}>
            Đóng xem trước
          </button>
        </div>
      }
    />
  );
}
