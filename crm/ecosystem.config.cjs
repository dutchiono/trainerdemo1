module.exports = {
  apps: [{
    name: "jontrainer-crm",
    script: "node_modules/next/dist/bin/next",
    args: "start -H 127.0.0.1 -p 3015",
    cwd: "/srv/miono/apps/jontrainer/current",
    env: { NODE_ENV: "production" },
  }],
};
