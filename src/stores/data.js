import { defineStore } from "pinia";
import {
  apiFetchPreferences,
  apiFetchIdigTrenchesNames,
  apiFetchSurvey,
  apiFetchTrenchVersion,
} from "@/services/ApiClient";
import { useAppStore } from "@/stores/app";
import { Notify } from "quasar";
import {
  lsLoadCheckedTrenchesVersion,
  lsStoreCheckedTrenchVersion,
  lsStoreProjectsPreferencesBase64,
} from "@/services/localStorageManager";
import {
  openDB,
  storeDataInIndexedDB,
  readDataInIndexedDB,
} from "@/services/indexedDbManager";
import { resolveProjectCrs } from "@/services/coordinateUtils";
import {
  buildUuidIndex,
  resolveRelatedItems,
} from "@/services/relationResolver";
import { normalizeText } from "@/services/helpers/textHelper";
import { replaceObjectContent } from "@/services/helpers/objectHelper";
import { itemsOfTrenches } from "@/services/helpers/trenchHelper";
import { runExpression } from "@/services/expertSearch";

export const useDataStore = defineStore("data", {
  state: () => ({
    projectPreferencesCRS: "WGS84",
    projectPreferencesTypes: null,
    projectPreferencesFields: null,
    projectPreferencesBase64: null,
    projectTrenchesNames: null,
    projectTrenchesRights: null,
    checkedTrenchesNames: [],
    checkedTrenchesData: {},
    checkedTrenchesVersion: lsLoadCheckedTrenchesVersion(),
    searchText: "",
    searchMode: "basic",
    syncPatches: "",
    syncTrench: "",
    syncNewVersion: "",
    selectedType: "Artifact",
    selectedItem: null,
    checkedFieldNames: [],
    // Holds the subset of items currently visible in the Tabulator table
    // (set by TheTable component when the user applies client-side filters)
    tableFilteredCheckedTrenchesItems: null,
    relationFilter: null,
  }),

  getters: {
    projectPreferencesTypesForOption(state) {
      if (state.projectPreferencesTypes) {
        const { lang } = useAppStore();
        let options = state.projectPreferencesTypes.map((field) => {
          return {
            label: field.labels[lang],
            value: {
              type: field.type,

              subtype: field.subtype,
            },
          };
        });
        return options;
      }
    },

    projectPreferencesTypesTranslation(state) {
      if (state.projectPreferencesTypes) {
        const { lang } = useAppStore();
        let options = {};
        state.projectPreferencesTypes.forEach((field) => {
          if (field.subtype) {
            options[field.subtype] =
              field.labels[lang] ?? options[field.subtype];
          } else {
            options[field.type] = field.labels[lang];
          }
        });
        return options;
      }
    },

    projectPreferencesTypesTranslationPlurals(state) {
      if (state.projectPreferencesTypes) {
        const { lang } = useAppStore();
        let options = {};
        state.projectPreferencesTypes.forEach((field) => {
          if (field.subtype) {
            options[field.subtype] =
              field.plurals?.[lang] ?? options[field.subtype];
          } else {
            options[field.type] = field.plurals?.[lang];
          }
        });
        return options;
      }
    },

    projectPreferencesFieldsWithTranslation(state) {
      const { lang } = useAppStore();
      if (!state.projectPreferencesFields) {
        return {};
      }

      let translatedLabels = state.projectPreferencesFields.map((field) => {
        return field.labels?.[lang] ?? field.label ?? field.field;
      });

      let langKeys = {};
      for (let field of this.projectPreferencesFields) {
        langKeys[field.field] =
          translatedLabels[this.projectPreferencesFields.indexOf(field)];
      }

      // if (fieldsSchema.Subtype) {
      //   //
      //   const subtypeLabel = fieldsSchema.Subtype.labels?.[lang] ?? "Subtype";
      //   langKeys = { ...langKeys, Subtype: subtypeLabel };
      // }
      const translationObj = {};
      state.projectPreferencesTypes.forEach((typeObj) => {
        if (typeObj.groups && Array.isArray(typeObj.groups)) {
          typeObj.groups.forEach((group) => {
            if (group.fields && Array.isArray(group.fields)) {
              group.fields.forEach((fieldObj) => {
                translationObj[fieldObj.field] =
                  (fieldObj.labels && fieldObj.labels[lang]) || "";
              });
            }
          });
        }
        Object.keys(translationObj).forEach((key) => {
          if (!langKeys[key] || langKeys[key] === "") {
            langKeys[key] = translationObj[key];
          }
        });
      });

      return langKeys;
    },

    firstTrench(state) {
      return state.projectTrenchesNames?.reverse()[0];
    },

    checkedTrenchesItems(state) {
      return itemsOfTrenches(state.checkedTrenchesData);
    },

    uuidIndexByTrench(state) {
      const index = {};
      for (const [trench, items] of Object.entries(state.checkedTrenchesData)) {
        index[trench] = buildUuidIndex(items);
      }
      return index;
    },

    itemByUuid(state) {
      const index = buildUuidIndex(state.checkedTrenchesItems);
      return (uuid) => index.get(uuid);
    },

    checkedTrenchesItemsPlans(state) {
      return state.checkedTrenchesItems.filter((item) =>
        item?.Type?.includes("Plan"),
      );
    },

    checkedTrenchesItemsSelectedType(state) {
      // Filtrage par Type
      let filteredItems = state.checkedTrenchesItems.filter((item) =>
        item?.Type?.includes(state.selectedType),
      );

      // Si aucun élément n'est trouvé avec Type, filtrer par Subtype
      if (filteredItems.length === 0) {
        filteredItems = state.checkedTrenchesItems.filter((item) =>
          item?.Subtype?.includes(state.selectedType),
        );
      }

      return filteredItems;
    },

    checkedTrenchesItemsSelectedTypeFiltered(state) {
      // Filtrage par RightsStatus
      const { isArchivedItemsHided } = useAppStore();
      if (!isArchivedItemsHided) {
        return state.checkedTrenchesItemsSelectedType;
      }
      let filteredItems = state.checkedTrenchesItemsSelectedType.filter(
        (item) => item?.RightsStatus != "Archived",
      );
      return filteredItems;
    },

    checkedTrenchesItemsSelectedTypeAndSearched(state) {
      // Early exit if no search text provided
      if (state.searchText.trim() === "") {
        return state.checkedTrenchesItemsSelectedTypeFiltered;
      }

      // Mode expert : évaluation d'une expression JMESPath
      if (state.searchMode === "expert") {
        return runExpression(
          state.checkedTrenchesItemsSelectedTypeFiltered,
          state.searchText,
        );
      }

      const searchText = state.searchText.trim();
      let result = [];

      // Séparation en groupes utilisant le OR
      const orGroups = searchText.split(/\sOR\s/).map((group) => group.trim());

      // Evaluation des groupes avec l'opérateur AND en priorité
      for (const group of orGroups) {
        let andTerms = group.split(/\sAND\s/).map((term) => term.trim());
        let andResult = state.checkedTrenchesItemsSelectedType;

        // Appliquer le filtrage pour chaque terme de la condition AND
        for (let term of andTerms) {
          andResult = searchWithTerm(andResult, term);
        }

        // Concaténer les résultats de la condition AND avec les résultats globaux
        result = result.concat(andResult);
      }

      // Supprimer les doublons du résultat final
      return Array.from(new Set(result));

      // Fonction auxiliaire pour effectuer une recherche avec un seul terme
      function searchWithTerm(items, term) {
        return term.includes(":")
          ? filterByProperty(items, term)
          : filterAllProperties(items, term);
      }

      // Filtre par propriété spécifique
      function filterByProperty(items, searchString) {
        let [searchProperty, searchText] = searchString.split(":");
        searchText = searchText.trim();

        // Vérifiez si le texte de recherche est sensible à la casse
        const isCaseSensitive =
          searchText.startsWith('"') && searchText.endsWith('"');

        // Supprimez les guillemets si présents
        if (isCaseSensitive) {
          searchText = searchText.substring(1, searchText.length - 1);
        } else {
          searchText = searchText
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
        }

        // Traduire la clé si nécessaire
        let translationTab = state.projectPreferencesFieldsWithTranslation;
        const propertyName = findRawKey(translationTab, searchProperty.trim());

        if (!propertyName) {
          return [];
        } // Si la propriété n'existe pas, retourner un tableau vide

        return items.filter((item) => {
          if (!Object.prototype.hasOwnProperty.call(item, propertyName)) {
            return false;
          }
          const value = String(item[propertyName]);
          return isCaseSensitive
            ? value.includes(searchText)
            : value
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .includes(searchText);
        });
      }

      // Filtre par toutes les propriétés
      function filterAllProperties(items, searchString) {
        let searchText = searchString.trim();

        // Vérifiez si le texte de recherche est sensible à la casse
        const isCaseSensitive =
          searchText.startsWith('"') && searchText.endsWith('"');

        // Supprimez les guillemets si présents
        if (isCaseSensitive) {
          searchText = searchText.substring(1, searchText.length - 1);
        } else {
          searchText = searchText
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
        }

        return items.filter((item) =>
          Object.values(item).some((val) =>
            isCaseSensitive
              ? String(val).includes(searchText)
              : String(val)
                  .toLowerCase()
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .includes(searchText),
          ),
        );
      }

      // Fonction pour trouver la clé brute basée sur la traduction
      function findRawKey(obj, searchProperty) {
        for (const key in obj) {
          if (obj[key].toLowerCase() === searchProperty.toLowerCase()) {
            return key;
          }
        }
        return searchProperty;
      }
    },

    checkedTrenchesItemsRelationFiltered(state) {
      const filter = state.relationFilter;
      if (
        !filter ||
        !filter.relation ||
        !filter.property ||
        !filter.value?.trim()
      ) {
        return state.checkedTrenchesItemsSelectedTypeAndSearched;
      }

      const needle = normalizeText(filter.value.trim());
      const indexByTrench = this.uuidIndexByTrench;
      const items = state.checkedTrenchesItemsSelectedTypeAndSearched;

      return items.filter((item) => {
        const related = resolveRelatedItems(
          item,
          filter.relation,
          indexByTrench[item.Trench],
        );
        return related.some((relatedItem) => {
          const haystack = normalizeText(relatedItem?.[filter.property] ?? "");
          return haystack.includes(needle);
        });
      });
    },
  },

  actions: {
    async fetchIdigTrenchesNames() {
      const { project } = useAppStore();
      return apiFetchIdigTrenchesNames().then((response) => {
        const TrenchesNamesForCurrentProject = response.data.trenches.filter(
          (trench) => trench.project === project && trench.name !== "undefined",
        );
        this.setProjectTrenchesNames(
          TrenchesNamesForCurrentProject.map((trench) => trench.name),
        );
        this.setProjectTrenchesRights(
          TrenchesNamesForCurrentProject.reduce((acc, trench) => {
            acc[trench.name] = trench.read_only;
            return acc;
          }, {}),
        );
      });
    },

    async fetchAndLoadPreferences(trench) {
      const { setIsLoaded } = useAppStore();
      const parseAndLoadPreferences = (rawPref) => {
        let cleanPreferences = "";
        try {
          cleanPreferences = JSON.parse(rawPref.replace(/,\s*(?=[}\]])/g, ""));
        } catch (e) {
          let message = `error: default preference file is not a valid json<br/>${e?.message}<br/>`;
          Notify.create({
            type: "negative",
            message,
            html: true,
            timeout: 10000,
          });
          throw e;
        }
        const resolvedCrs = resolveProjectCrs(
          cleanPreferences.crs,
          cleanPreferences.project,
        );
        if (resolvedCrs) {
          this.setProjectPreferencesCrs(resolvedCrs);
        }
        this.setProjectPreferencesTypes(cleanPreferences.types);
        this.setProjectPreferencesFields(cleanPreferences.fields);
      };

      return apiFetchPreferences(trench).then((response) => {
        // Store locally preferences in case of pushing trenches
        this.setProjectPreferencesBase64(response.data.preferences);
        // Store preferences also in localStorage for next session
        lsStoreProjectsPreferencesBase64(response.data.preferences);

        let decodedPref = decodeURIComponent(
          escape(window.atob(response.data.preferences)),
        );
        parseAndLoadPreferences(decodedPref);
        setIsLoaded(true);
      });
    },

    addCheckedTrenchesData(trenchList) {
      trenchList.map(async (trenchName) => {
        try {
          const response = await apiFetchTrenchVersion(trenchName);

          if (
            response.data.length >= 1 &&
            response.data[0].version === this.checkedTrenchesVersion[trenchName]
          ) {
            const db = await openDB();
            const localSurvey = await readDataInIndexedDB(db, trenchName);
            this.checkedTrenchesData[trenchName] = JSON.parse(localSurvey);
          } else {
            await fetchDataAndUpdateStorage(trenchName);
          }
        } catch (error) {
          console.error(`Error processing trench ${trenchName}: ${error}`);
        }
      });

      const fetchDataAndUpdateStorage = async (trenchName) => {
        try {
          const response = await apiFetchSurvey(trenchName);

          if (!response) {
            console.error(`Error: Empty response for trench ${trenchName}`);
            return;
          }

          this.checkedTrenchesVersion[trenchName] = response.data.version;

          if (response.data.surveys) {
            this.checkedTrenchesData[trenchName] = this.addTrenchNameToItems(
              response.data.surveys,
              trenchName,
            );
          }

          const db = await openDB();
          await storeDataInIndexedDB(
            db,
            trenchName,
            this.checkedTrenchesData[trenchName],
          );
          lsStoreCheckedTrenchVersion({
            trenchName,
            version: response.data.version,
          });
        } catch (error) {
          console.error(
            `Error fetching data for trench ${trenchName}: ${error}`,
          );
        }
      };
    },

    async UpdateSyncTrenchData(trenchName, surveys) {
      this.checkedTrenchesData[trenchName] = this.addTrenchNameToItems(
        surveys,
        trenchName,
      );

      // Update IndexedDB
      const db = await openDB();
      await storeDataInIndexedDB(
        db,
        trenchName,
        this.checkedTrenchesData[trenchName],
      );
    },

    // Updated in place: the item form may hold a reference to a trench item.
    // A conflict resolved without item is an item deleted.
    keepResolvedConflicts({ trenchName, conflicts }) {
      const trenchItems = this.checkedTrenchesData[trenchName];
      conflicts.forEach(({ id, item }) => {
        const storedIndex = trenchItems.findIndex(
          ({ IdentifierUUID }) => IdentifierUUID === id,
        );
        if (!item) {
          if (storedIndex !== -1) {
            trenchItems.splice(storedIndex, 1);
          }
        } else if (storedIndex !== -1) {
          replaceObjectContent({
            target: trenchItems[storedIndex],
            source: { ...item, Trench: trenchName },
          });
        } else {
          trenchItems.push({ ...item, Trench: trenchName });
        }
      });
    },

    addTrenchNameToItems(items, trenchName) {
      return items.map((obj) => {
        // add property 'Trench' to item object to indicate the trench it is originated and since property "source" doesn't seems to be consistent.
        return { ...obj, Trench: trenchName };
      });
    },
    removeCheckedTrenchesData(trenchList) {
      trenchList.forEach((trenchName) => {
        delete this.checkedTrenchesData[trenchName];
      });
    },

    trenchtoSync(trenchName) {
      return this.checkedTrenchesData[trenchName].map((obj) => {
        // remove property "Trench" before pushing data. It was added temporarly for helping webapp identifying items
        const newObj = Object.assign({}, obj);
        delete newObj.Trench;
        return newObj;
      });
    },

    // ACTIONS : STATES SETTERS :
    setProjectPreferencesTypes(projectPreferencesTypes) {
      this.projectPreferencesTypes = projectPreferencesTypes;
    },

    setProjectPreferencesCrs(projectPreferencesCRS) {
      this.projectPreferencesCRS = projectPreferencesCRS;
    },

    setProjectPreferencesFields(projectPreferencesFields) {
      this.projectPreferencesFields = projectPreferencesFields;
    },

    setProjectPreferencesBase64(projectPreferencesBase64) {
      this.projectPreferencesBase64 = projectPreferencesBase64;
    },

    setSelectedType(selectedType) {
      this.selectedType = selectedType;
    },

    setSelectedItem(selectedItem) {
      this.selectedItem = selectedItem;
    },

    setCheckedFieldNames(checkedFieldNames) {
      this.checkedFieldNames = checkedFieldNames;
    },

    setProjectTrenchesNames(projectTrenchesNames) {
      this.projectTrenchesNames = projectTrenchesNames;
    },
    setProjectTrenchesRights(projectTrenchesRights) {
      this.projectTrenchesRights = projectTrenchesRights;
    },

    setCheckedTrenchesNames(checkedTrenchesNames) {
      this.checkedTrenchesNames = checkedTrenchesNames;
    },

    setSearchText(searchText) {
      this.searchText = searchText;
    },

    setSearchMode(searchMode) {
      this.searchMode = searchMode;
    },

    setTableFilteredCheckedTrenchesItems(items) {
      this.tableFilteredCheckedTrenchesItems = items;
    },

    setRelationFilter(relationFilter) {
      this.relationFilter = relationFilter;
    },

    setSyncPatches(syncPatches) {
      this.syncPatches = syncPatches;
    },
    setSyncTrench(syncTrench) {
      this.syncTrench = syncTrench;
    },
    setSyncNewVersion(syncNewVersion) {
      this.syncNewVersion = syncNewVersion;
    },
  },
});
