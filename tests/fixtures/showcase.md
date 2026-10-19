---
title: 템플릿 개선 쇼케이스
description: 깊이 구분, 상세 정보, 진행률, 검색, 접근성을 한 번에 확인하는 샘플입니다.
author: 문서팀
date: 2026-10-19
---

# 시스템 설계 개요

## 아키텍처
- 프론트엔드 렌더링 계층은 사용자가 보는 마인드맵 HTML을 생성하며 d3 기반 레이아웃과 foreignObject 텍스트를 사용합니다
  > 렌더링은 **markmap-view**가 담당하고, 이 계층은 템플릿과 상호작용만 덧입힙니다.
  > 상세 문서는 [markmap 공식 사이트](https://markmap.js.org)를 참고하세요.
  - 템플릿 엔진
    - 노드 렌더러
      - 텍스트 노드
        - 아주 깊은 레벨 1
          - 아주 깊은 레벨 2
  - **굵은 글씨**와 *기울임*, `inline code`, ~~취소선~~
  - [링크 예시](https://example.com) 와 [다른 링크](https://markmap.js.org)
- 백엔드
  > MCP 서버가 마크다운을 받아 HTML 파일을 만듭니다.
  - MCP 서버
  - 내보내기 (Playwright)

## 작업 목록
- 1분기
  - [x] 요구사항 정리
  - [x] 템플릿 구조 파악
  - [ ] 깊이별 타이포그래피
- 2분기
  - [ ] 호버 카드
  - [ ] 선택 패널
    > 노드를 클릭하면 오른쪽에 상세 패널이 열립니다.
  - [ ] 검색

## 코드와 표
- ```js
  const a = 1;
  console.log(a);
  ```
- | 이름 | 값 | 설명 |
  |---|---|---|
  | alpha | 1 | 첫 번째 항목입니다 |
  | beta | 2 | 두 번째 항목입니다 |
  | gamma | 3 | 세 번째 항목입니다 |

## 형제 많은 노드
- 항목 01
- 항목 02
- 항목 03
- 항목 04
- 항목 05
- 항목 06
- 항목 07
- 항목 08
- 항목 09
- 항목 10
- 항목 11
- 항목 12

## 이미지와 긴 라벨
- English Mixed 한글 혼용 Label That Is Quite Long To Check Wrapping Behavior In Narrow Nodes
- ![마크맵 로고](https://markmap.js.org/favicon.png)
- 설명이 없는 이미지 ![](https://markmap.js.org/favicon.png)
