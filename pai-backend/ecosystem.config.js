module.exports = {
  apps: [
    {
      name: "pai-backend",
      script: "server.js",
      instances: "max",
      exec_mode: "cluster",
      autorestart: true,
      watch: false,
      max_memory_restart: "200M"
    }
  ]
};
