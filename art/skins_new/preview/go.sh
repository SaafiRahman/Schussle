# go.sh name items size views extra-query
S="C:/Users/saafi/AppData/Local/Temp/claude/s/819660334660/scratchpad"
cp /c/Homework/Skidle/art/skins_new/glb/*.glb "$S/pub/models/skier/"
n=$(echo "$2" | tr ',' '\n' | wc -l); v=$(echo "$4" | tr ',' '\n' | wc -l)
node "$S/harness/shot.mjs" "$S/shots/$1.png" "http://localhost:5199/?s=$3&items=$(echo "$2" | sed 's/+/%2B/g')&views=$4&$5" $((v*$3)) $((n*$3))
