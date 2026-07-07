---
name: prd-generator
description: >
  Transforma necessidades de negócio levantadas em reuniões com clientes em PRDs completos e estruturados, prontos para uso em plataformas low-no-code. Use esta skill SEMPRE que o usuário mencionar: gerar PRD, documento de requisitos, transformar reunião em requisitos, levantamento de requisitos, histórias de usuário, requisitos funcionais, requisitos de produto, ou quando o usuário quiser documentar o que foi discutido em uma reunião com cliente. Também acione quando o usuário disser "criar PRD", "montar PRD", "escrever PRD", "doc de requisitos", "transformar notas em PRD", ou quando colar transcrição/anotações de reunião e quiser transformar em documento estruturado. O PRD segue o modelo padrão com Visão Geral, Objetivos, Histórias de Usuário e Requisitos Detalhados com prioridade MoSCoW e critérios de aceitação. Quando solicitado output visual/HTML, aplique o design system do projeto atual ou use diretrizes visuais genéricas.
---

# Skill: PRD Generator — Da Reunião ao Documento de Requisitos

Esta skill transforma insumos de reuniões com clientes (transcrições, anotações, resumos) em PRDs completos e estruturados, prontos para implementação em plataformas low/no-code.

---

## 1. FLUXO DE EXECUÇÃO

Siga esta sequência sempre:

```
1. INGERIR → Receber insumos da reunião
2. EXTRAIR → Identificar necessidades e problemas
3. ESTRUTURAR → Organizar em modelo PRD padrão
4. VALIDAR → Sinalizar lacunas e pontos em aberto
5. GERAR → Produzir o documento final (.md)
```

---

## 2. INGESTÃO DE INSUMOS

### Formatos aceitos
- Transcrição bruta de reunião (texto colado)
- Anotações de bullet points
- Áudio transcrito (texto)
- E-mails ou documentos com levantamentos
- Descrição verbal do usuário sobre a conversa

### Perguntas de clarificação (se necessário)
Se os insumos estiverem vagos, faça **no máximo 3 perguntas objetivas** antes de gerar o PRD:

1. **Contexto:** Qual é o problema principal que o cliente quer resolver? Qual o processo atual (dor)?
2. **Escopo:** Quais são os módulos ou funcionalidades mencionadas?
3. **Plataforma:** Em qual plataforma low/no-code será implementado? (Ex: Bubble, Glide, Retool, AppMaster, WeWeb, n8n, etc.)

**Importante:** Se houver insumo suficiente, gere o PRD diretamente sem fazer perguntas. Preencha lacunas com marcações `[CONFIRMAR COM CLIENTE]`.

---

## 3. MODELO DE PRD — ESTRUTURA OBRIGATÓRIA

Gere sempre um arquivo `.md` seguindo **exatamente** esta estrutura:

```markdown
# PRD — [Nome do Sistema/Produto]
### Documento de Requisitos do Produto (PRD)
**Versão:** 1.0  
**Data:** [data atual]  
**Status:** Em Revisão  

---

## Sumário
1. [Visão Geral](#visão-geral)
2. [Objetivos e Metas](#objetivos-e-metas)
3. [Histórias de Usuário](#histórias-de-usuário)
4. [Mapa de Telas](#mapa-de-telas)
5. [Fluxos de Navegação](#fluxos-de-navegação)
6. [Especificação de Telas](#especificação-de-telas)
7. [Modelo de Dados](#modelo-de-dados)
8. [Requisitos Detalhados](#requisitos-detalhados)
9. [Considerações Técnicas](#considerações-técnicas)
10. [Dependências](#dependências)
11. [Questões em Aberto](#questões-em-aberto)
12. [Métricas de Sucesso](#métricas-de-sucesso)

---

## Visão Geral

### Descrição
[Parágrafo de 3-5 linhas descrevendo o sistema, seu propósito e o que ele substitui/melhora]

### Contexto e Problema Atual
[Descreve o processo atual, as dores, ferramentas usadas hoje e por que são insuficientes]

### Proposta de Valor
- **Para [perfil 1]:** [benefício direto]
- **Para [perfil 2]:** [benefício direto]
- **Para a organização:** [impacto global]

### Prazo Crítico
[Se mencionado. Caso contrário, omitir ou usar "[CONFIRMAR COM CLIENTE]"]

---

## Objetivos e Metas

1. **[Objetivo 1]** — descrição direta do que será alcançado
2. **[Objetivo 2]** — ...
[Mínimo 5, máximo 15 objetivos mensuráveis]

---

## Histórias de Usuário

### [Módulo/Tema 1]

**US-01** — Como **[perfil]**, eu quero **[ação]**, para que **[benefício]**.

**US-02** — Como **[perfil]**, eu quero **[ação]**, para que **[benefício]**.

[Agrupar por módulos/temas. Mínimo 5 histórias, sem limite máximo]

---

## Mapa de Telas

Lista todas as páginas/telas do sistema. Serve como inventário para o builder montar a estrutura de navegação na plataforma.

| ID | Nome da Tela | Perfis com Acesso | Módulo | Descrição Resumida |
|----|-------------|-------------------|--------|-------------------|
| TELA-01 | [Ex: Dashboard do Gestor] | [Ex: gestor, admin] | [Ex: Gestão de Equipe] | [1-2 linhas do propósito da tela] |
| TELA-02 | ... | ... | ... | ... |

---

## Fluxos de Navegação

Descreve os caminhos percorridos pelo usuário entre as telas, incluindo condicionais. Use o formato de passos numerados com condições explícitas.

### Fluxo [N]: [Nome do Fluxo]
**Perfil:** [quem executa]  
**Gatilho:** [o que inicia o fluxo]

```
1. Usuário acessa [TELA-XX]
2. Preenche [campo ou ação]
3. Clica em [botão]
   ├── SE [condição A] → vai para [TELA-YY] | exibe [mensagem/alerta]
   └── SE [condição B] → vai para [TELA-ZZ] | exibe [mensagem/alerta]
4. [próximo passo]
```

[Criar um fluxo para cada jornada principal identificada na reunião]

---

## Especificação de Telas

Para cada tela do Mapa de Telas, detalhar:

### [TELA-01] — [Nome da Tela]
**Perfis com acesso:** [lista]  
**Descrição:** [o que o usuário vê e pode fazer]

**Componentes da tela:**
- [Cabeçalho / Título / Breadcrumb]
- [Lista / Tabela / Cards / Formulário — descrever o componente principal]
- [Ações disponíveis: botões, links, filtros]

**Campos do formulário (se aplicável):**

| Campo | Tipo | Obrigatório | Validação / Origem dos Dados |
|-------|------|-------------|------------------------------|
| [Ex: Nome do colaborador] | Texto | Sim | Mín. 3 caracteres |
| [Ex: Cargo destino] | Select | Sim | Lista de cargos ativos do sistema |
| [Ex: Data de início] | Data | Sim | Não pode ser anterior à data atual |
| [Ex: Motivo da movimentação] | Textarea | Sim | Máx. 500 caracteres |

**Regras de negócio da tela:**
- RN-01: [condição] → [comportamento do sistema]
- RN-02: [condição] → [comportamento do sistema]

**Estados da tela:**
- Estado vazio (sem dados)
- Estado com dados
- Estado de erro / validação
- Estado de carregamento (loading)

[Repetir esta seção para cada tela do Mapa]

---

## Modelo de Dados

Lista as entidades principais, seus campos e relacionamentos. É a base para montar o banco no no-code.

### Entidades

#### [Entidade 1: ex. Colaborador]
| Campo | Tipo | Obrigatório | Observação |
|-------|------|-------------|------------|
| id | UUID | Sim | Gerado automaticamente |
| nome_completo | Texto | Sim | |
| cargo | Relação → Cargo | Sim | |
| area | Relação → Área | Sim | |
| status | Enum: ativo / inativo / afastado | Sim | |
| data_admissao | Data | Sim | |
| [outros campos] | | | |

#### [Entidade 2: ex. SolicitacaoMovimentacao]
| Campo | Tipo | Obrigatório | Observação |
|-------|------|-------------|------------|
| id | UUID | Sim | |
| colaborador | Relação → Colaborador | Sim | |
| tipo | Enum: admissao / demissao / transferencia | Sim | |
| status | Enum: rascunho / enviada / em_analise / aprovada / rejeitada | Sim | |
| solicitante | Relação → Usuario | Sim | |
| data_solicitacao | DateTime | Sim | Automático |
| data_competencia | Data | Sim | Sempre dia 1º do mês |
| [outros campos] | | | |

### Relacionamentos
```
Colaborador → pertence a → Área (N:1)
Área → pertence a → Empresa (N:1)
SolicitacaoMovimentacao → referencia → Colaborador (N:1)
SolicitacaoMovimentacao → criada por → Usuario (N:1)
[etc.]
```

---

## Requisitos Detalhados

### Requisitos Funcionais

| ID | Requisito | Prioridade | Critérios de Aceitação |
|----|-----------|------------|------------------------|
| RF-001 | **[Nome curto do requisito]:** [descrição completa do comportamento esperado do sistema] | Must-Have | (1) [critério verificável]; (2) [critério verificável]; (3) [critério verificável] |
| RF-002 | ... | Should-Have | ... |

### Requisitos Não-Funcionais

| ID | Requisito | Prioridade | Critérios de Aceitação |
|----|-----------|------------|------------------------|
| RNF-001 | **[Performance/Segurança/Usabilidade etc.]:** [descrição] | Must-Have | (1) [critério]; (2) [critério] |

---

## Considerações Técnicas

- **Plataforma:** [low/no-code escolhida]
- **Integrações necessárias:** [APIs, sistemas legados, serviços externos]
- **Autenticação/Perfis de acesso:** [perfis identificados]
- **Volume de dados esperado:** [se mencionado]
- **Restrições técnicas:** [limitações conhecidas]

---

## Dependências

- [Dependência 1: sistema, dado ou decisão externa necessária]
- [Dependência 2: ...]

---

## Questões em Aberto

| # | Questão | Responsável | Prazo |
|---|---------|-------------|-------|
| 1 | [Dúvida ou decisão pendente] | [Cliente / Time] | [CONFIRMAR] |
| 2 | ... | ... | ... |

---

## Métricas de Sucesso

| Métrica | Situação Atual | Meta |
|---------|---------------|------|
| [Ex: Tempo de processamento de movimentação] | [Ex: 3 dias via e-mail] | [Ex: < 4 horas no sistema] |
| ... | ... | ... |
```

---

## 4. COMO GERAR O MAPA DE TELAS

A partir das histórias de usuário e dos requisitos, infira todas as telas necessárias. Regra prática:

- Cada verbo de ação do usuário ("visualizar", "solicitar", "aprovar", "configurar") geralmente corresponde a uma tela ou estado de tela
- Agrupe ações relacionadas na mesma tela (ex: "listar solicitações" + "filtrar" ficam na mesma tela)
- Telas de administração/configuração geralmente ficam separadas das telas operacionais
- Sempre inclua: tela de login, tela inicial (dashboard) e telas de erro/vazio quando relevante

**Prefixos padrão de ID:**
- `TELA-` para telas completas
- `MODAL-` para modais/overlays
- `DRAWER-` para painéis laterais

---

## 5. COMO GERAR OS FLUXOS DE NAVEGAÇÃO

Gere um fluxo para cada jornada principal. Jornada principal = sequência de ações que entrega valor completo ao usuário (ex: "abrir solicitação", "aprovar pedido", "consultar histórico").

**Regras:**
- Todo fluxo começa com um gatilho claro (botão clicado, página acessada, notificação recebida)
- Condicionais devem ser explícitas: use `SE [condição] → [resultado]`
- Fluxos de erro são obrigatórios quando há validação envolvida
- Notificações e e-mails disparados pelo sistema devem aparecer no fluxo como passos

---

## 6. COMO GERAR A ESPECIFICAÇÃO DE TELAS

Para cada tela do mapa, siga esta lógica:

**Tipos de campo aceitos:**
`Texto | Número | Email | Senha | Data | DateTime | Select | Multi-select | Checkbox | Radio | Toggle | Textarea | File Upload | Relação (busca em outra entidade)`

- Se o campo é um **Select**: especificar se os valores são lista fixa (listar os valores) ou dinâmicos (de qual entidade vêm)
- Validações comuns: Obrigatório, Mín/máx caracteres, Formato (CPF, CNPJ, e-mail), Intervalo de datas, Unicidade

**Regras de negócio da tela** — use este padrão exato:
```
RN-XX: SE [campo/condição] = [valor] → [ação: bloquear / exibir alerta / notificar / calcular / redirecionar]
```

**Estados obrigatórios** — toda tela de lista/tabela deve especificar o comportamento em:
- Estado vazio (sem dados ainda)
- Estado de loading
- Estado de erro de sistema

---

## 7. COMO GERAR O MODELO DE DADOS

A partir das telas e requisitos, identifique as entidades. Regras:

- Cada "coisa" que o sistema armazena e recupera é uma entidade (Colaborador, Cargo, Área, Solicitação, Aprovação...)
- Campos de Select geralmente apontam para outra entidade (Relação) ou são Enums com valores fixos
- Sempre inclua campos de auditoria em todas as entidades: `criado_em`, `atualizado_em`, `criado_por`
- Enums devem ter todos os valores possíveis listados

**Tipos para o modelo:**
```
Texto | Número | Decimal | Boolean | Data | DateTime | UUID
Enum: [valor1 / valor2 / valor3]
Relação → [NomeEntidade] (N:1) | (N:N)
```

---

## 8. REGRAS DE PRIORIDADE MoSCoW

Classifique cada requisito usando estas definições:

| Prioridade | Definição |
|------------|-----------|
| **Must-Have** | Sem isso, o sistema não funciona. Bloqueador de entrega. |
| **Should-Have** | Importante, mas o sistema pode ser lançado sem. Deve ir na primeira iteração pós-lançamento. |
| **Could-Have** | Desejável se houver tempo/recurso disponível. |
| **Nice-to-Have** | Futuro. Não bloqueia nem impede nada. |

**Regra de ouro:** Se o cliente usou as palavras "preciso", "fundamental", "não funciona sem", "obrigatório" → Must-Have. Se usou "seria bom", "no futuro", "se der" → Could-Have ou Nice-to-Have.

---

## 9. CRITÉRIOS DE ACEITAÇÃO — COMO ESCREVER

Cada requisito deve ter **pelo menos 3 critérios de aceitação** verificáveis. Use sempre a forma:

> (N) O sistema [verbo no presente] + [comportamento específico e mensurável]

**Bons exemplos:**
- ✅ `(1) O sistema bloqueia novas solicitações recebidas após o dia 25 do mês`
- ✅ `(2) O usuário recebe notificação em até 5 minutos após a aprovação`
- ✅ `(3) O relatório pode ser exportado em .xlsx e .pdf`

**Evitar:**
- ❌ `(1) O sistema funciona bem`
- ❌ `(2) A interface é intuitiva`
- ❌ `(3) O desempenho é bom`

---

## 10. HISTÓRIAS DE USUÁRIO — PERFIS PADRÃO

Se os perfis não forem mencionados explicitamente na reunião, use os mais comuns para o contexto:

- `administrador do sistema` — configurações, permissões, parametrização
- `gestor de área` — visualização da equipe, aprovações, solicitações
- `analista / operador` — execução de processos do dia a dia
- `colaborador` — acesso a informações próprias
- `diretor / executivo` — visão estratégica, relatórios consolidados

---

## 11. DESIGN SYSTEM (para outputs visuais/HTML)

Quando gerar **interfaces de visualização, dashboards ou protótipos HTML** junto ao PRD, aplique o design system do projeto atual, se disponível. Caso o usuário não especifique outro design system, use o padrão do `boilerplate-next` deste workspace.

**Diretrizes visuais padrão (boilerplate-next):**
```
Stack visual:
- Tailwind CSS v4
- shadcn style: new-york
- shadcn baseColor: neutral
- Componentes shadcn em @components/ui
- Utilitario cn em @lib/utils
- Primitivos interativos com @base-ui/react
- Icones com lucide-react

Tipografia:
- Fonte: IBM Plex Sans Variable
- Body: font-sans, text-foreground, bg-background
- Headings: font-heading/font-sans, peso 500-600, sem letter-spacing negativo em interfaces compactas

Tokens CSS obrigatorios:
- --background: oklch(1 0 0)
- --foreground: oklch(0.145 0 0)
- --card: oklch(1 0 0)
- --card-foreground: oklch(0.145 0 0)
- --primary: oklch(0.205 0 0)
- --primary-foreground: oklch(0.985 0 0)
- --secondary: oklch(0.97 0 0)
- --secondary-foreground: oklch(0.205 0 0)
- --muted: oklch(0.97 0 0)
- --muted-foreground: oklch(0.556 0 0)
- --border: oklch(0.922 0 0)
- --input: oklch(0.922 0 0)
- --ring: oklch(0.708 0 0)
- --radius: 0.625rem

Componentes:
- Buttons: usar Button de @components/ui/button, variantes default/outline/secondary/ghost/destructive/link
- Radius: rounded-lg como base, derivados de --radius
- Bordas: border-border
- Focus: focus-visible:ring-ring/50
- Estados: loading, empty e error sempre visiveis em tabelas/listas
- Icones em botoes: lucide-react, tamanho padrao 16px

Paleta:
- Neutros shadcn como base, nao usar azul generico como primary
- Destructive: oklch(0.577 0.245 27.325)
- Graficos: --chart-1 a --chart-5 neutros
```

> Se o projeto tiver um design system próprio diferente do `boilerplate-next`, pergunte ao usuário ou consulte os arquivos de referência disponíveis antes de gerar o output visual.

---

## 12. QUALIDADE E VALIDAÇÃO

Antes de entregar o PRD, verifique internamente:

**Conteúdo de negócio:**
- [ ] Todos os módulos citados na reunião têm ao menos 1 história de usuário?
- [ ] Todos os requisitos têm prioridade MoSCoW definida?
- [ ] Todos os requisitos têm pelo menos 3 critérios de aceitação verificáveis?
- [ ] As questões em aberto foram levantadas para pontos não esclarecidos?
- [ ] As métricas de sucesso contrastam situação atual vs. meta?

**Pronto para interface (one-shot kill):**
- [ ] O Mapa de Telas cobre todas as ações das histórias de usuário?
- [ ] Cada tela tem perfis de acesso definidos?
- [ ] Todos os formulários têm campos especificados com tipo e validação?
- [ ] Campos do tipo Select têm origem dos dados definida (lista fixa ou entidade)?
- [ ] Todos os fluxos principais têm condicionais explícitas (SE → ENTÃO)?
- [ ] Regras de negócio estão no formato `RN-XX: SE [condição] → [ação]`?
- [ ] O Modelo de Dados cobre todas as entidades mencionadas nas telas?
- [ ] Todas as entidades têm campos de auditoria (criado_em, criado_por)?
- [ ] Relacionamentos entre entidades estão mapeados com cardinalidade (N:1 / N:N)?

**Marcação de lacunas:** Sempre que uma informação importante não estiver disponível nos insumos, use `[CONFIRMAR COM CLIENTE]` em vez de inventar dados.

---

## 13. OUTPUT ESPERADO

1. **Arquivo principal:** `prd-[nome-do-sistema].md` salvo em `/mnt/user-data/outputs/`
2. **Opcional (se solicitado):** Dashboard HTML de visualização do PRD com o design system do projeto

Após gerar o arquivo, apresente ao usuário:
- Link para download do arquivo `.md`
- Resumo em 3-5 bullets dos pontos de atenção e lacunas identificadas
- Lista das "Questões em Aberto" para revisão com o cliente

---

## 14. EXEMPLO DE TRANSFORMAÇÃO

**Input (trecho de reunião):**
> "A gente precisa de um sistema pra centralizar as solicitações de férias. Hoje o funcionário manda e-mail pro RH, o RH anota numa planilha, aí avisa o gestor pelo WhatsApp. Às vezes o gestor não vê e a férias não é aprovada a tempo. Queremos que o próprio funcionário solicite, o gestor aprove, e o RH só valide no final."

**Output gerado (trecho):**

```markdown
## Visão Geral
O **Sistema de Gestão de Férias** centraliza o processo de solicitação, aprovação e validação de férias...

## Histórias de Usuário
**US-01** — Como **colaborador**, eu quero solicitar minhas férias diretamente no sistema, para não precisar enviar e-mail ao RH.
**US-02** — Como **gestor**, eu quero receber notificação de solicitações pendentes, para aprovar ou recusar em tempo hábil.

## Requisitos Detalhados
| RF-001 | **Portal de solicitação de férias pelo colaborador:** o sistema deve... | Must-Have | (1) O colaborador acessa formulário...; (2) A solicitação registra as datas...; (3) O status é visível... |
```

---

## Referências

- `references/prd-exemplo.md` — PRD de referência completo com estrutura e nível de detalhe esperado
