# Deploy Emerald Water stack: fresh build, recreate containers, prune stopped/old artifacts.
# Run from repo root: .\scripts\deploy.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$FrontendEnv = Join-Path $Root "frontend\.env.docker"
if (-not (Test-Path $FrontendEnv)) {
    Write-Host "Missing $FrontendEnv — copy frontend\.env.docker.example to frontend\.env.docker and set values." -ForegroundColor Red
    exit 1
}

$DockerComposeArgs = @("compose", "--env-file", $FrontendEnv, "-f", "$Root\docker-compose.yml")
if (Test-Path "$Root\docker-compose.override.yml") {
    $DockerComposeArgs += @("-f", "$Root\docker-compose.override.yml")
}

Write-Host "==> Building images (--no-cache)"
& docker @DockerComposeArgs build --no-cache

Write-Host "==> Recreating and starting containers (detached)"
& docker @DockerComposeArgs up -d --force-recreate --remove-orphans

Write-Host "==> Removing stopped containers (replaced by recreate)"
docker container prune -f

Write-Host "==> Removing dangling images left after rebuild"
docker image prune -f

Write-Host "==> Done. Status:"
& docker @DockerComposeArgs ps
