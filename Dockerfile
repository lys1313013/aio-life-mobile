# 和 Web 一样，镜像只使用已经构建并验证的静态文件。
FROM nginx:1.30.6-alpine3.24
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY dist/build/h5/ /srv/h5/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s --retries=3 \
    CMD curl -fsS --max-time 3 http://127.0.0.1:8080/index.html | grep -q 'AIO Life Mobile'
