'use client';

import { lazy, Suspense, type ComponentProps } from 'react';
import { PreviewLoading } from './preview-loading';

const loadPreview = () => import('./preview-components');
const Preview = lazy(() => loadPreview().then((module) => ({ default: module.DocumentPreview })));

export const PreviewPaper = lazy(() => loadPreview().then((module) => ({ default: module.Paper })));

export function LazyDocumentPreview(props: ComponentProps<typeof Preview>) {
  return (
    <Suspense fallback={<PreviewLoading title={props.title} onClose={props.onClose} />}>
      <Preview {...props} />
    </Suspense>
  );
}
