import { DocumentPaper } from '../features/documents/components/document-paper';
import { businessDocumentCase, type BusinessKind } from './business-document-cases';

export function BusinessDocument({
  kind,
  long = false,
  economy = false,
  halfDay = false,
}: {
  kind: BusinessKind;
  long?: boolean;
  economy?: boolean;
  halfDay?: boolean;
}) {
  const sample = businessDocumentCase(kind, long, halfDay);
  return (
    <DocumentPaper
      name={sample.name}
      code={`BM-${kind.toUpperCase()}-01`}
      fields={sample.fields}
      values={sample.values}
      printConfig={{ ...sample.printConfig, economy }}
      context={{
        code: `YC-${kind.toUpperCase()}-2026-001`,
        date: '2026-11-30',
        status: 'PENDING',
        requester: 'Nguyễn Minh Anh',
        unit: 'Phòng vận hành',
        position: 'Chuyên viên',
        templateVersion: 1,
      }}
    />
  );
}
