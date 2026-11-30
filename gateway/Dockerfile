# Image de la passerelle : la configuration est embarquée dans l'image (immuable, versionnée),
# ce qui évite un montage de fichier impossible en Docker-in-Docker (CI GitLab)
FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/nginx.conf
USER 101
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=10 CMD wget -qO- http://127.0.0.1:8080/health || exit 1
