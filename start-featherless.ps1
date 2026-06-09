param(
  [string]$Model = "Qwen/Qwen3-Coder-30B-A3B-Instruct"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$apiKey = $env:FEATHERLESS_API_KEY
if ([string]::IsNullOrWhiteSpace($apiKey)) {
  $secureKey = Read-Host "Enter your Featherless API key" -AsSecureString
  $keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
  try {
    $apiKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
  }
}

if ([string]::IsNullOrWhiteSpace($apiKey)) {
  throw "A Featherless API key is required."
}

if (-not $Model.StartsWith("openai/")) {
  $Model = "openai/$Model"
}

$aiderCandidates = @(
  "C:\tmp\sagini-aider\Scripts\aider.exe",
  (Join-Path $PSScriptRoot ".aider-venv\Scripts\aider.exe"),
  (Join-Path $HOME ".local\bin\aider.exe")
)
$aiderPath = $aiderCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $aiderPath) {
  throw "Aider is not installed. Run the Aider setup for this project first."
}

$env:OPENAI_API_KEY = $apiKey
try {
  & $aiderPath `
    --openai-api-base "https://api.featherless.ai/v1" `
    --model $Model `
    --model-settings-file (Join-Path $PSScriptRoot ".aider.model.settings.yml") `
    --model-metadata-file (Join-Path $PSScriptRoot ".aider.model.metadata.json") `
    --map-tokens 2048
} finally {
  Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
}
