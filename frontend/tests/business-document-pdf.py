"""Acceptance checks for three actual business forms, including long documents."""
from pathlib import Path
import re
import pymupdf

root = Path(__file__).resolve().parents[1] / 'test-results' / 'documents'
checks = 0
for kind, title, prefix, count in [('leave', 'ĐƠN XIN NGHỈ PHÉP', 'NP', 30), ('purchase', 'YÊU CẦU MUA HÀNG', 'VT', 35), ('travel', 'ĐƠN XIN CÔNG TÁC', 'CT', 30)]:
    for variant in ('short','long','economy'):
        document = pymupdf.open(root / f'{kind}-{variant}.pdf')
        text = '\n'.join(page.get_text() for page in document)
        normalized = ' '.join(text.split())
        assert title in text, (kind, variant, 'title')
        assert 'Chuyên viên' not in text, (kind, variant, 'requester metadata')
        if kind != 'travel':
            assert 'Nguyễn Minh Anh' not in text, (kind, variant, 'requester metadata')
        assert 'NGƯỜI PHÊ DUYỆT' in text, (kind, variant, 'signature')
        checks += 3
        assert 'NV-00128' in text, (kind, variant, 'employee metadata')
        reference = f'Số: YC-{kind.upper()}-2026-001'
        assert normalized.count(reference) == 1 and 'SỐ:' not in text, (kind, variant, reference)
        assert 'Ngày .../.../......' in text, (kind, variant, 'signature date')
        assert 'Kính gửi:' in text, (kind, variant, 'recipient')
        checks += 4
        if variant != 'long':
            assert len(document) <= (1 if kind == 'leave' else 2), f'{kind}-{variant}: normal form exceeds its page budget'
            checks += 1
        else:
            assert re.findall(prefix + r'-\d{3}', text) == [f'{prefix}-{i:03}' for i in range(1, count+1)], (kind, 'missing/repeated content')
            checks += 1
        if kind == 'leave':
            assert 'Sáng' in text and 'Chiều' in text and 'Phép dự kiến sau nghỉ' in text and '0900 000 128' in text, (kind,'leave details')
        elif kind == 'purchase':
            assert 'Chưa bao gồm VAT' in text and 'Trần Hoàng Nam' in text and 'bảng báo giá' in text, (kind,'purchase details')
            assert re.search(r'VT-001\s*-', text), (kind,'item delimiter')
        else:
            assert 'Chuyển khoản' in normalized and '0000 0000 1234' in normalized and '14/12/2026' in normalized and 'KẾ TOÁN / NGÂN SÁCH' in normalized, (kind,'travel finance details')
            assert re.search(r'CT-001\s*-', text), (kind,'expense delimiter')
            assert 'Đà Nẵng - Phòng' in text, (kind,'destination delimiter')
        checks += 1
        if kind in ('leave','travel'):
            assert '07/12/2026' in text and '09/12/2026' in text, (kind, 'dates')
            checks += 1
        if kind in ('purchase','travel'):
            amount = (945000000 if variant == 'long' else 4500000) if kind == 'purchase' else (232500000 if variant == 'long' else 1500000)
            assert f'{amount:,}'.replace(',', '.') in text, (kind, variant, 'missing/formatted total')
            checks += 1
        for page in document:
            assert abs(page.rect.width - 595.28) < 1 and abs(page.rect.height - 841.89) < 1
            assert page.get_text().strip(), (kind, variant, 'blank page')
            for x0,y0,x1,y1,*_ in page.get_text('blocks'):
                assert x0 >= 40 and x1 <= page.rect.width - 40, (kind, variant, 'horizontal clipping')
                assert y0 >= 35 and y1 <= page.rect.height - 35, (kind, variant, 'vertical clipping')
            if kind in ('purchase','travel') and re.search(prefix+r'-\d{3}', page.get_text()):
                assert ('Tên hàng / Quy cách' if kind == 'purchase' else 'Khoản chi / Nội dung') in page.get_text(), (kind, 'missing table header')
            checks += 3
        if variant == 'economy':
            for page in document:
                for drawing in page.get_drawings():
                    for color in (drawing.get('fill'),drawing.get('color')):
                        if color: assert max(color)-min(color) < .015, (kind,'colored economy output')
            checks += 1
        print(f'{kind}-{variant}: {len(document)} A4 page(s)')
print(f'{checks} business PDF checks passed: business content, dates, pagination, signatures, grayscale and print margins.')
half = pymupdf.open(root/'leave-half.pdf')
half_text = half[0].get_text()
assert len(half) == 1 and '0,5' in half_text and '9,5' in half_text and 'Chiều' in half_text
assert '07/12/2026' in half_text
assert ' '.join(half_text.split()).count('Số: YC-LEAVE-2026-001') == 1
print('Half-day leave PDF passed: same-day afternoon leave, 0.5 day and remaining balance displayed.')
