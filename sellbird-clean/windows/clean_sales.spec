# PyInstaller-specificatie voor "Clean Sales.exe" (bouwen op Windows: pyinstaller clean_sales.spec)
from PyInstaller.utils.hooks import collect_all

datas = [("nl", "nl"), ("defaults", "defaults"), ("clean-sales.ico", ".")]
binaries, hiddenimports = [], []
for pkg in ("sellbird", "uvicorn", "fastapi", "starlette", "mcp", "keyring", "pydantic",
            "dns", "aiosmtplib", "aiosqlite", "bs4", "webview", "pystray", "pytz", "certifi", "pythonnet", "clr_loader", "proxy_tools", "bottle"):
    d, b, h = collect_all(pkg)
    datas += d
    binaries += b
    hiddenimports += h

a = Analysis(
    ["app.py"],
    datas=datas,
    binaries=binaries,
    hiddenimports=hiddenimports,
    # Playwright wordt alleen voor LinkedIn gebruikt (staat uit); scheelt ~100 MB.
    excludes=["playwright", "tkinter", "pytest", "matplotlib", "numpy"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name="Clean Sales",
    icon="clean-sales.ico",
    console=False,
    upx=False,
    version="version_info.txt",
)
coll = COLLECT(exe, a.binaries, a.datas, name="Clean Sales", upx=False)
