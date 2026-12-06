# syntax=docker/dockerfile:1
# Imagen del juego: backend .NET + app Angular compilada en wwwroot (docs/05-arquitectura.md).
# Destino: homelab Linux amd64. Construir con:  docker build --platform linux/amd64 -t cien-chamacos-dijeron .
# Objetivos: "final" (por defecto, la app) y "migrate" (efbundle de una sola ejecución, ADR 0006).

# ---------- 1. App Angular ----------
FROM --platform=$BUILDPLATFORM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build -- --configuration production

# ---------- 2. Backend ----------
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY global.json Directory.Build.props .editorconfig ./
COPY .config/dotnet-tools.json .config/
COPY src/Domain/CienChamacos.Domain.csproj src/Domain/
COPY src/Application/CienChamacos.Application.csproj src/Application/
COPY src/Infrastructure/CienChamacos.Infrastructure.csproj src/Infrastructure/
COPY src/Api/CienChamacos.Api.csproj src/Api/
RUN dotnet restore src/Api/CienChamacos.Api.csproj -r linux-x64
COPY src/ src/
RUN dotnet publish src/Api/CienChamacos.Api.csproj -c Release -r linux-x64 --self-contained false --no-restore -o /out/app

# ---------- 3. Bundle de migraciones ----------
FROM build AS bundle
RUN dotnet tool restore \
 && dotnet restore src/Infrastructure/CienChamacos.Infrastructure.csproj -r linux-x64 \
 && dotnet ef migrations bundle \
      --project src/Infrastructure --startup-project src/Infrastructure \
      --configuration Release --runtime linux-x64 --self-contained \
      --output /out/efbundle --force

# ---------- 4. migrate: aplica las migraciones y termina ----------
# runtime-deps chiseled: sin shell ni gestor de paquetes; "extra" trae ICU (InvariantGlobalization=false).
FROM mcr.microsoft.com/dotnet/runtime-deps:10.0-noble-chiseled-extra AS migrate
COPY --from=bundle /out/efbundle /efbundle
USER $APP_UID
ENTRYPOINT ["/efbundle"]
CMD ["--connection", "Data Source=/data/juego.db"]

# ---------- 5. final: la app ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled-extra AS final
WORKDIR /app
COPY --from=build /out/app ./
COPY --from=web /web/dist/web/browser ./wwwroot/
# Usuario sin privilegios de la imagen chiseled (UID 1654). /data debe ser suyo en el host.
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_gcServer=0
EXPOSE 8080
# M11: la imagen chiseled no trae curl ni shell; el chequeo es un subcomando de la propia app (GET /salud por loopback).
HEALTHCHECK --interval=30s --timeout=6s --start-period=30s --retries=3 \
  CMD ["dotnet", "CienChamacos.Api.dll", "--healthcheck"]
ENTRYPOINT ["dotnet", "CienChamacos.Api.dll"]

