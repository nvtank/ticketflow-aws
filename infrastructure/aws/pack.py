"""Build only from allowlisted workspace sources, never from a whole checkout."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[2]
dest = root / '.local'
dest.mkdir(mode=0o700, exist_ok=True)
with ZipFile(dest / 'source.zip', 'w', ZIP_DEFLATED) as archive:
    for name in ['package.json','pnpm-workspace.yaml','pnpm-lock.yaml','.npmrc','tsconfig.json',
                 'packages','apps/api','apps/web','infrastructure/aws/Dockerfile']:
        path = root / name
        for file in (path.rglob('*') if path.is_dir() else [path]):
            rel = file.relative_to(root)
            if any(i in {'node_modules','test','coverage','dist','generated'} or
                   (i.startswith('.') and i != '.npmrc') for i in rel.parts):
                continue
            if file.is_symlink() or not file.is_file() or file.suffix in {'.log','.tsbuildinfo','.pem','.key'}:
                continue
            archive.write(file, rel)
