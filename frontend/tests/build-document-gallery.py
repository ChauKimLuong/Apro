"""Provide a browser-readable alternative to opening binary PDFs in the IDE."""
from pathlib import Path
import pymupdf

root = Path(__file__).resolve().parents[1] / 'test-results' / 'documents'
samples = [('leave', 'Đơn xin nghỉ phép'), ('purchase', 'Yêu cầu mua hàng'), ('travel', 'Đơn xin công tác'), ('leave-half', 'Nghỉ phép nửa ngày')]
sections = []
for key, title in samples:
    filename = key + ('.pdf' if key == 'leave-half' else '-short.pdf')
    document = pymupdf.open(root / filename)
    pages = []
    for index, page in enumerate(document):
        image = f'{key}-preview.png' if index == 0 else f'{key}-preview-{index+1}.png'
        page.get_pixmap(matrix=pymupdf.Matrix(1.7, 1.7)).save(str(root / image))
        pages.append(f'<p class="page-number">Trang {index+1}/{len(document)}</p><img src="{image}" alt="{title}, trang {index+1}">')
    sections.append(f'<section id="{key}"><header><h2>{title}</h2><a href="{filename}" download>Tải PDF</a></header>{"".join(pages)}</section>')
html = '''<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Xem các mẫu giấy A4</title><style>
*{box-sizing:border-box}body{margin:0;padding:24px;background:#edf1f5;color:#203044;font:15px/1.5 system-ui,sans-serif}main{max-width:1020px;margin:auto}h1{font-size:24px;margin:0 0 16px}nav{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:24px}a{color:#174e78}section{margin-bottom:40px;scroll-margin-top:16px}header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:12px}h2{margin:0;font-size:20px}img{display:block;width:100%;height:auto;background:white;box-shadow:0 2px 14px #1e35431a}.page-number{font-size:13px;color:#63748a;margin:18px 0 8px}@media(max-width:600px){body{padding:12px}}
</style></head><body><main><h1>Các mẫu giấy A4 đã cập nhật</h1><nav>'''
html += ''.join(f'<a href="#{key}">{title}</a>' for key, title in samples)
html += '</nav>' + ''.join(sections) + '</main></body></html>'
(root / 'xem-mau-a4.html').write_text(html, encoding='utf-8')
print('Updated HTML gallery and PNG previews, including every PDF page.')
