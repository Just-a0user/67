n=$1; d=pk/$n; mkdir -p $d; cd $d
u=$(npm view @fontsource/$n dist.tarball 2>/dev/null) || exit 0; [ -z "$u" ] && { echo "fehlt $n"; exit 0; }
curl -sf -m 60 "$u" -o p.tgz || { echo "kein $n"; exit 0; }
f=$(tar tzf p.tgz | grep -E 'files/.*-latin-400-normal\.woff$' | head -1); [ -z "$f" ] && f=$(tar tzf p.tgz | grep -E 'files/.*-latin-[0-9]+-(normal|italic)\.woff$' | head -1)
[ -n "$f" ] && tar xzOf p.tgz "$f" > ../../fonts/$n.woff; rm -f p.tgz
