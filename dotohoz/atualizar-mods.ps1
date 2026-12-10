# Copia a versão mais recente de cada mod para dotohoz/downloads e escreve dotohoz/downloads/mods.json.
# Rodar de dentro da pasta "EMGN Site":  powershell -ExecutionPolicy Bypass -File dotohoz\atualizar-mods.ps1
# Depois é só publicar (commit + push).
$ErrorActionPreference = "Stop"
$site = Split-Path -Parent $PSScriptRoot          # ...\EMGN Site
$studio = Split-Path -Parent $site                # ...\APSO STUDIO
$out = Join-Path $PSScriptRoot "downloads"
New-Item -ItemType Directory -Force $out | Out-Null

# id = nome usado na página; pasta e filtro = onde ficam as versões prontas
$mods = @(
  @{ id = "core";           dir = "APSO Core\APSO Core versões";                  filter = "*.jar" },
  @{ id = "tumcase";        dir = "APSO Core\mod_core_code\mods_teste";            filter = "APSOTumCase-*.jar" },
  @{ id = "aicarino";       dir = "APSO Aicanio\APSO AIcarino versões";            filter = "*.jar" },
  @{ id = "customskins";    dir = "APSO Custom Skin\APSO Custom skins versões";    filter = "*.jar" },
  @{ id = "simplemachines"; dir = "APSO SimpleMachines\APSO SimpleMachine Versões"; filter = "*.jar" },
  @{ id = "zoom";           dir = "APSO Zoom\APSO Zoom versões";                   filter = "*.jar" },
  @{ id = "eleti";          dir = "coisax dos modi";                               filter = "APSO Eleti*.jar" },
  @{ id = "shaders";        dir = "APSO Shaders\APSO Shaders versões";             filter = "*.zip" }
)

$list = [ordered]@{}
foreach ($m in $mods) {
  $src = Join-Path $studio $m.dir
  $f = Get-ChildItem -Path $src -Filter $m.filter -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $f) { Write-Host "sem arquivo: $($m.id) ($src)"; continue }
  # nome sem espaços para o link: core-1.2.55.jar
  $ver = [regex]::Match($f.BaseName, '\d+(\.\d+)+').Value
  $name = "$($m.id)-$ver$($f.Extension)"
  Get-ChildItem $out -Filter "$($m.id)-*" | Where-Object Name -ne $name | Remove-Item -Force
  Copy-Item $f.FullName (Join-Path $out $name) -Force
  $list[$m.id] = [ordered]@{ file = $name; version = $ver; mb = [math]::Round($f.Length / 1MB, 1) }
  Write-Host ("ok {0,-15} {1}" -f $m.id, $name)
}
$json = $list | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $out "mods.json"), $json, (New-Object Text.UTF8Encoding $false))
Write-Host "pronto: $out\mods.json"
