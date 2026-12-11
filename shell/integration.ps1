# Tern shell integration for PowerShell.
# Sent to the shell with -EncodedCommand (so no execution policy is involved).
# - OSC 9;9  : tells the app the current directory (Windows Terminal convention)
# - OSC 133  : marks prompt/command boundaries, the app draws command blocks from it
# - optional : a compact two-line prompt with folder and git branch

$global:__ctOrigPrompt = $function:prompt
$global:__ctFirstPrompt = $true

function global:__ctBranch([string]$dir) {
  while ($dir) {
    $head = Join-Path $dir '.git\HEAD'
    if (Test-Path -LiteralPath $head -PathType Leaf) {
      $ref = Get-Content -LiteralPath $head -TotalCount 1
      if ($ref -match '^ref: refs/heads/(.+)$') { return $Matches[1] }
      return $ref.Substring(0, [Math]::Min(7, $ref.Length))
    }
    $parent = Split-Path -Parent $dir
    if (-not $parent -or $parent -eq $dir) { break }
    $dir = $parent
  }
  return $null
}

function global:prompt {
  $ok = $?
  $code = if ($ok) { 0 } elseif ($global:LASTEXITCODE) { $global:LASTEXITCODE } else { 1 }
  $e = [char]27
  $loc = $executionContext.SessionState.Path.CurrentLocation
  $isFs = $loc.Provider.Name -eq 'FileSystem'

  $marks = ''
  if (-not $global:__ctFirstPrompt) {
    # end of the previous command, then a blank separator line that starts the new block
    $marks += "$e]133;D;$code$e\$e]133;A$e\`n"
  }
  if ($isFs) { $marks += "$e]9;9;$($loc.ProviderPath)$e\" }
  $global:__ctFirstPrompt = $false

  if ($global:__ctPretty -and $isFs) {
    $path = $loc.ProviderPath
    if ($path.StartsWith($HOME, [StringComparison]::OrdinalIgnoreCase)) { $path = '~' + $path.Substring($HOME.Length) }
    $line = "$e[1;34m$path$e[0m"
    $branch = __ctBranch $loc.ProviderPath
    if ($branch) { $line += " $e[90m$global:__ctOn$e[0m $e[35m$branch$e[0m" }
    $arrow = if ($ok) { "$e[32m❯$e[0m" } else { "$e[31m❯$e[0m" }
    return "$marks$line`n$arrow "
  }
  return "$marks$(& $global:__ctOrigPrompt)"
}
