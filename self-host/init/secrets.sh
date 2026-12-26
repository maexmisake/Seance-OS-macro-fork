#!/bin/sh
# Makes this installation's private values: passwords, signing keys, and the
# certificates the services recognise each other by. They live only in the
# `secrets` volume.
#
# Runs before every start and only adds what is missing, so a value never
# changes once made and an update that needs a new one gets it.
set -eu
umask 022
cd /secrets
if [ -e .restore-incomplete ]; then
  echo 'Incomplete restore. Keep this project stopped and restore under a new name.' >&2
  exit 1
fi
mkdir -p values rpc postgres fusionauth-db fusionauth provision workspace \
  web-fetch sync-service lexical-service

# keep <name> <command...>: the command's output, saved the first time.
keep() {
  name=$1
  shift
  if [ ! -s "values/$name" ]; then
    "$@" > "values/$name.tmp"
    mv "values/$name.tmp" "values/$name"
  fi
}
# save <file>: the new content of a file, swapped in whole.
save() {
  cat > "$1.tmp"
  mv "$1.tmp" "$1"
}
value() { cat "values/$1"; }

for name in postgres_password fusionauth_db_password fusionauth_admin_password \
  fusionauth_api_key fusionauth_client_secret jwt_secret internal_key \
  document_permission internal_call url_signing account_link_state; do
  keep "$name" openssl rand -hex 32
done
keep mcp_credentials openssl rand -base64 32
keep api_token.key openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:2048
keep api_token.pub openssl pkey -in values/api_token.key -pubout

# The installation's certificate authority and the three V1 RPC identities.
# shortcut: the certificates last ten years and nothing renews them; delete
# /secrets/rpc and /secrets/values/rpc_ca.* to make new ones.
keep rpc_ca.key openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256
keep rpc_ca.pem openssl req -x509 -new -key values/rpc_ca.key -days 3650 \
  -subj '/CN=Seance OS internal services' \
  -addext basicConstraints=critical,CA:TRUE,pathlen:0 \
  -addext keyUsage=critical,keyCertSign,cRLSign
for service in authentication-service document-storage-service search-processing-service; do
  mkdir -p "$service/rpc/$service"
  [ -s "rpc/$service/ca.pem" ] && continue
  mkdir -p "rpc/$service"
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 \
    > "rpc/$service/key.pem"
  openssl req -x509 -new -key "rpc/$service/key.pem" -days 3650 \
    -CA values/rpc_ca.pem -CAkey values/rpc_ca.key -subj "/CN=$service" \
    -addext "subjectAltName=URI:spiffe://macro.com/local/$service" \
    -addext basicConstraints=critical,CA:FALSE \
    -addext keyUsage=critical,digitalSignature \
    -addext extendedKeyUsage=serverAuth,clientAuth \
    -out "rpc/$service/cert.pem"
  cp values/rpc_ca.pem "rpc/$service/ca.pem"
done

database="postgres://macro:$(value postgres_password)@postgres:5432/macrodb"
internal=$(value internal_key)

# Only this setup job sees values/ and the CA key. Rebuild the read-only
# directories from the original installation on every start, including upgrades.
for service in authentication-service document-storage-service search-processing-service; do
  for file in ca.pem cert.pem key.pem; do
    save "$service/rpc/$service/$file" < "rpc/$service/$file"
  done
done
save postgres/password < values/postgres_password
save fusionauth-db/password < values/fusionauth_db_password
save provision/services.env <<EOF
export DATABASE_URL='$database'
EOF

# All four public APIs verify the same browser tokens.
save web-fetch/services.env <<EOF
export INTERNAL_API_KEY='$internal'
export JWT_SECRET_KEY='$(value jwt_secret)'
export MACRO_API_TOKEN_PUBLIC_KEY='$(value api_token.pub)'
EOF

save authentication-service/services.env <<EOF
$(cat web-fetch/services.env)
export DATABASE_URL='$database'
export SERVICE_INTERNAL_AUTH_KEY='$internal'
export ACCOUNT_LINK_STATE_SECRET='$(value account_link_state)'
export FUSIONAUTH_API_KEY_SECRET_KEY='$(value fusionauth_api_key)'
export FUSIONAUTH_CLIENT_SECRET_KEY='$(value fusionauth_client_secret)'
export MACRO_API_TOKEN_PRIVATE_SECRET_KEY='$(value api_token.key)'
EOF

save document-storage-service/services.env <<EOF
$(cat web-fetch/services.env)
export DATABASE_URL='$database'
export DATABASE_URL_READONLY='$database'
export SYNC_SERVICE_AUTH_KEY='$internal'
export DOCUMENT_STORAGE_SERVICE_AUTH_KEY='$internal'
export DOCUMENT_PERMISSION_JWT='$(value document_permission)'
export MCP_CREDENTIALS_KEY_SECRET_NAME='$(value mcp_credentials)'
EOF

save search-processing-service/services.env <<EOF
export DATABASE_URL='$database'
export DATABASE_URL_READONLY='$database'
export INTERNAL_API_KEY='$internal'
export INTERNAL_API_SECRET_KEY='$internal'
EOF

save workspace/services.env <<EOF
$(cat web-fetch/services.env)
export DATABASE_URL='$database'
export MACRO_DB_URL='$database'
export INTERNAL_API_SECRET_KEY='$internal'
export SYNC_SERVICE_AUTH_KEY='$internal'
export DOCUMENT_STORAGE_SERVICE_AUTH_KEY='$internal'
export URL_SIGNING_HMAC='$(value url_signing)'
EOF

save sync-service/services.env <<EOF
export INTERNAL_API_SECRET_KEY='$internal'
export DSS_INTERNAL_AUTH_KEY='$internal'
export DOCUMENT_PERMISSIONS_SECRET='$(value document_permission)'
EOF

save lexical-service/services.env <<EOF
export INTERNAL_AUTH_KEY='$internal'
export SYNC_SERVICE_AUTH_KEY='$internal'
EOF

# Read by the sign-in server; init/kickstart.json picks its values out of here.
save fusionauth/fusionauth.env <<EOF
export DATABASE_ROOT_PASSWORD='$(value fusionauth_db_password)'
export DATABASE_PASSWORD='$(value fusionauth_db_password)'
export SEANCE_API_KEY='$(value fusionauth_api_key)'
export SEANCE_ADMIN_PASSWORD='$(value fusionauth_admin_password)'
export SEANCE_CLIENT_SECRET='$(value fusionauth_client_secret)'
export SEANCE_JWT_SECRET='$(value jwt_secret)'
export SEANCE_INTERNAL_KEY='$internal'
EOF
