$ErrorActionPreference = 'Stop'

corepack pnpm infra:up
Write-Host 'Waiting for MongoDB...'
Start-Sleep -Seconds 8

# Docker Mongo container should remain reachable from inside the container network.
# Initialize replica set if it has not been initialized.
docker compose exec mongo mongosh 'mongodb://root:rootpassword@localhost:27017/admin' -c "try { rs.status().ok } catch(e) { rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]}) }"

Write-Host 'Infrastructure is starting.'
