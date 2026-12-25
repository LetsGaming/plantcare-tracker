export default class MoreInfoMapper {
  static mapMoreInfo(moreInfo: APIMoreInfo): MoreInfo {
    return {
      links: Array.isArray(moreInfo?.links) ? [...moreInfo.links] : [],
      ai: moreInfo?.ai || "",
    };
  }

  static convertToMoreInfo(response: APIMoreInfo | APIMoreInfo[] | null | undefined): MoreInfo[] {
    if (!response) {
      return [];
    }

    if (Array.isArray(response)) {
      return response.map((item) => this.mapMoreInfo(item));
    }

    return [this.mapMoreInfo(response)];
  }
}
