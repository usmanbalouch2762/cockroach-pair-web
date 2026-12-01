FROM node:20
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
RUN mkdir -p sessions tmp-auth
ENV PORT=3000
EXPOSE 3000
CMD ["node", "index.js"]
