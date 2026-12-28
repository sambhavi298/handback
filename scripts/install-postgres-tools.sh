#!/usr/bin/env bash
# GitHub's computers have older Postgres tools. A backup needs the same version as the database: 18.
set -euo pipefail
sudo apt-get update -q && sudo apt-get install -yq postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt-get install -yq postgresql-client-18
