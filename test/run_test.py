"""Test filler.js + tsv.js trên form giả lập. Chạy: python3 test/run_test.py"""
import json
import pathlib
import subprocess
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent

# Dòng copy từ Excel: có ô bọc ngoặc kép (địa chỉ có xuống dòng)
ROW = '1\t51C-123.45\tXe tải\tHino\t8 tấn\t2020\tCông ty ABC\tTP. Hồ Chí Minh\tBến Thành\t"12 Lê Lợi\nQ1"\t31/12/2027\r\n'


def parse_row(text):
    js = (
        f"import('{(ROOT / 'src/tsv.js').as_uri()}')"
        f".then(m => console.log(JSON.stringify(m.parseExcelRow({json.dumps(text)}))))"
    )
    out = subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def main():
    values = parse_row(ROW)
    assert values[9] == "12 Lê Lợi\nQ1", values
    mapping = json.loads((ROOT / "mappings/cap-phu-hieu.json").read_text())
    assert len(values) == len(mapping["fields"]), (len(values), len(mapping["fields"]))

    with sync_playwright() as p:
        page = p.chromium.launch().new_page()
        page.goto((ROOT / "test/form.html").as_uri())
        page.add_script_tag(path=str(ROOT / "src/filler.js"))
        report = page.evaluate("([v, m]) => window.__dvcFill(v, m)", [values, mapping])
        got = page.evaluate("""() => ({
            bks: bks.value, loai: document.querySelector('[name=loaiPH]').value,
            nhan: document.querySelector('[name=nhanHieu]').value,
            tinh: tinh.value, xa: xa.options[xa.selectedIndex].text,
            diachi: document.querySelector('[name=diaChi]').value,
            han: document.querySelector('[name=hanDK]').value, changes: window.changes })""")

    for r in report:
        print(f"  {r['status']:9} {r['col']}")
    print(got)
    bad = [r for r in report if r["status"] != "ok"]
    assert not bad, bad
    assert got["bks"] == "51C-123.45"
    assert got["loai"] == "1"
    assert got["tinh"] == "79"
    assert got["xa"] == "Phường Bến Thành"
    assert got["diachi"] == "12 Lê Lợi\nQ1"
    assert "tinh" in got["changes"]
    print("PASS")


if __name__ == "__main__":
    sys.exit(main())
