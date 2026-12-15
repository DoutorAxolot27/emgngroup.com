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

Add-Type -AssemblyName System.IO.Compression.FileSystem
# lê o META-INF/mods.toml de dentro do .jar: versão do Minecraft e se precisa do APSO Core
function Read-ModInfo($jar) {
  $info = @{ mc = ""; core = $false; modid = "" }
  if ($jar.Extension -ne ".jar") { return $info }
  $zip = [IO.Compression.ZipFile]::OpenRead($jar.FullName)
  try {
    $entry = $zip.GetEntry("META-INF/mods.toml")
    if ($entry) {
      $reader = New-Object IO.StreamReader($entry.Open())
      $toml = $reader.ReadToEnd(); $reader.Close()
      # o primeiro modId é o do próprio mod; se outro "apso_core" aparece, é dependência
      $self = [regex]::Match($toml, 'modId\s*=\s*"([^"]+)"').Groups[1].Value
      $info.modid = $self
      $info.core = ($self -ne "apso_core") -and ($toml -match 'modId\s*=\s*"apso_core"')
      $m = [regex]::Match($toml, 'modId\s*=\s*"minecraft"[\s\S]*?versionRange\s*=\s*"\[?([0-9.]+)')
      if ($m.Success) { $info.mc = $m.Groups[1].Value }
    }
  } finally { $zip.Dispose() }
  return $info
}

$list = [ordered]@{}
$keep = @("mods.json")
foreach ($m in $mods) {
  $src = Join-Path $studio $m.dir
  $f = Get-ChildItem -Path $src -Filter $m.filter -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $f) { Write-Host "sem arquivo: $($m.id) ($src)"; continue }
  $info = Read-ModInfo $f
  # nome do arquivo = ID de verdade do mod (o modId de dentro do .jar) + versão: apso_core-1.2.55.jar
  $fileId = if ($info.modid) { $info.modid } else { "apso_$($m.id)" }
  $ver = [regex]::Match($f.BaseName, '\d+(\.\d+)+').Value
  $name = "$fileId-$ver$($f.Extension)"
  $keep += $name
  Copy-Item $f.FullName (Join-Path $out $name) -Force
  # todas as versões que existem na pasta (mais nova primeiro)
  $all = Get-ChildItem -Path $src -Filter $m.filter -File | ForEach-Object { [regex]::Match($_.BaseName, '\d+(\.\d+)+').Value } | Where-Object { $_ } | Sort-Object { [version]($_ -replace '^(\d+\.\d+)$', '$1.0') } -Descending -Unique
  $list[$m.id] = [ordered]@{ file = $name; modid = $fileId; version = $ver; mb = [math]::Round($f.Length / 1MB, 1); mc = $info.mc; core = $info.core; versions = @($all) }
  Write-Host ("ok {0,-15} {1}" -f $m.id, $name)
}
# apaga as versões antigas (e os nomes antigos)
Get-ChildItem $out -File | Where-Object { $keep -notcontains $_.Name } | Remove-Item -Force
$json = $list | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $out "mods.json"), $json, (New-Object Text.UTF8Encoding $false))
Write-Host "pronto: $out\mods.json"
