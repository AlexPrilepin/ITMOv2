FROM python:3.13-alpine
WORKDIR /app
RUN mkdir /data && chown 10001:10001 /data
COPY server.py ./
COPY web/ ./web/
USER 10001:10001
EXPOSE 8080
CMD ["python", "-B", "-u", "server.py", "--host", "0.0.0.0", "--db", "/data/tasks.sqlite"]
