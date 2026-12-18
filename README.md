# Classificador de Estabelecimentos no Google Maps — TCC

Extensão de navegador em Blazor WebAssembly para classificação de estabelecimentos e análise de avaliações.

## Sobre o projeto

Projeto de TCC em Engenharia de Computação no CEFET-MG, voltado a complementar a escolha de estabelecimentos por critérios de classificação e informações de avaliações.

## Funcionalidades

- Interface de extensão para consulta e organização de estabelecimentos.
- Classificação por critérios como avaliação, distância, preço e sentimento.
- Integração com serviços externos e com o projeto [API de Análise de Sentimentos](https://github.com/Jean-Paul-Gretred/API-Sentimento-TCC).

## Tecnologias

C# · .NET 9 · Blazor WebAssembly · JavaScript · Browser Extension

## Estrutura do projeto

- `Pages/` e `Layout/`: interface.
- `Utils/`: utilitários.
- `wwwroot/`: manifesto, scripts e recursos da extensão.
- `GoogleMapsSorter.csproj`: projeto Blazor.

## Como explorar

Com o SDK .NET 9 instalado, execute `dotnet restore` e `dotnet build -c Release`. Configure os serviços exigidos pela aplicação em ambiente local; para testar a extensão, utilize a pasta de distribuição que contém o manifesto, gerada conforme a configuração do projeto. A API complementar não está integralmente publicada.

## Observações

Este repositório é uma versão de portfólio para demonstrar conhecimentos técnicos. Configurações de ambiente, credenciais e integrações externas devem ser preparadas localmente; não utilize dados de produção. A execução não foi validada nesta revisão de documentação.

## Autor

**Jean Paul Venicio Batinga** — Engenheiro de Computação (CEFET-MG) e desenvolvedor .NET.

[LinkedIn](https://www.linkedin.com/in/jean-paul-venicio-batinga/) · [GitHub](https://github.com/Jean-Paul-Gretred)
