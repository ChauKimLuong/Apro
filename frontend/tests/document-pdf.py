"""Check PDFs printed from the production document fixture with Chromium."""
import re
from pathlib import Path
import pymupdf

root = Path(__file__).resolve().parents[1] / 'test-results' / 'documents'
checks = 0
for name in ('short', 'long', 'formal', 'business', 'band', 'geometric', 'frame', 'geometric-long', 'economy', 'economy-override', 'color-override'):
    document = pymupdf.open(root / f'{name}.pdf')
    content = '\n'.join(page.get_text() for page in document)
    assert 'PGN-2026-00128' not in content and 'Số:' not in content, (name, 'reference should be opt-in')
    checks += 1
    expected = 45 if name in ('long', 'geometric-long') else 3
    assert re.findall(r'HH-\d{3}', content) == [f'HH-{i:03}' for i in range(1, expected + 1)], name
    assert 'NGƯỜI NHẬN HÀNG' in content, name
    assert '30/11/2026' in content, name
    assert 'Tiếp tục chỉnh sửa' not in content and 'In / Lưu PDF' not in content, name
    checks += 4
    if name not in ('long', 'formal', 'business', 'geometric-long'):
        assert len(document) == 1, 'Short delivery document should fit one A4 page'
        checks += 1
    for page in document:
        assert abs(page.rect.width - 595.28) < 1 and abs(page.rect.height - 841.89) < 1, name
        assert page.get_text().strip(), f'{name}: empty page'
        if re.search(r'HH-\d{3}', page.get_text()):
            assert 'Tên hàng / Quy cách' in page.get_text(), f'{name}: missing repeated table header'
            checks += 1
        for x0, y0, x1, y1, *_ in page.get_text('blocks'):
            assert x0 >= 40 and x1 <= page.rect.width - 40, f'{name}: text outside horizontal print margins'
            assert y0 >= 35 and y1 <= page.rect.height - 35, f'{name}: text outside vertical print margins'
        checks += 3
    if name in ('economy', 'economy-override'):
        for page in document:
            # No colored text, fills or motif paths survive economy mode.
            for drawing in page.get_drawings():
                for key in ('color', 'fill'):
                    color = drawing.get(key)
                    if color:
                        assert max(color) - min(color) < .015, f'{name}: colored drawing in economy mode'
            for block in page.get_text('dict')['blocks']:
                for line in block.get('lines', []):
                    for span in line['spans']:
                        color = span['color']
                        rgb = [(color >> shift) & 255 for shift in (16,8,0)]
                        assert max(rgb) - min(rgb) <= 2, f'{name}: colored text in economy mode'
        checks += 1
    if name == 'geometric-long':
        # The corner artwork belongs to the first letterhead, never repeated over later rows.
        for page in list(document)[1:]:
            assert not any(d.get('fill_opacity', 1) < .2 for d in page.get_drawings()), 'Decoration repeated on continued page'
        checks += 1
    if name in ('band', 'geometric', 'frame', 'color-override'):
        assert any(
            color and max(color) - min(color) > .05
            for drawing in document[0].get_drawings()
            for color in (drawing.get('fill'), drawing.get('color'))
        ), f'{name}: color override or decoration lost'
        checks += 1
print(f'{checks} PDF checks passed: A4 size, full row retention, repeated headers, signatures and print margins.')
