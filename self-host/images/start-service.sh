#!/bin/sh
# Starts a service with this installation's private values in its environment.
# RPC_IDENTITY names the certificate it proves itself with, if it has one.
set -eu
# Absent where a service is not trusted with them (code execution).
[ ! -r /secrets/services.env ] || . /secrets/services.env
if [ -n "${RPC_IDENTITY:-}" ]; then
  rpc=/secrets/rpc/$RPC_IDENTITY
  INTERNAL_RPC_CERTIFICATE=$(cat "$rpc/cert.pem")
  INTERNAL_RPC_PRIVATE_KEY=$(cat "$rpc/key.pem")
  INTERNAL_RPC_CA_BUNDLE=$(cat "$rpc/ca.pem")
  export INTERNAL_RPC_CERTIFICATE INTERNAL_RPC_PRIVATE_KEY INTERNAL_RPC_CA_BUNDLE
fi
exec "$@"
